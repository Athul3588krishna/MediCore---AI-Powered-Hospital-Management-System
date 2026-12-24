import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  ShieldCheck,
  UserRound,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import api from "../../services/api";

const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

function getIceServers() {
  const custom = import.meta.env.VITE_WEBRTC_ICE_SERVERS;
  if (!custom) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(custom);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_ICE_SERVERS;
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function WebRtcCallModal({ videoAppt, currentUserRole, onClose }) {
  const roomId = videoAppt?.meetingRoomId || "";

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pcRef = useRef(null);
  const wsRef = useRef(null);
  const remotePeerIdRef = useRef(null);
  const pendingIceRef = useRef([]);
  const mediaStateRef = useRef({ audioEnabled: true, videoEnabled: true });
  const closingByUserRef = useRef(false);

  const [callState, setCallState] = useState("connecting"); // connecting | waiting | negotiating | connected | error
  const [statusMessage, setStatusMessage] = useState("Initializing secure WebRTC session...");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [hasLocalAudio, setHasLocalAudio] = useState(false);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const [remoteHasStream, setRemoteHasStream] = useState(false);
  const [remoteMediaState, setRemoteMediaState] = useState({ audioEnabled: true, videoEnabled: true });
  const [remoteRole, setRemoteRole] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (callState !== "connected") {
      setElapsedSeconds(0);
      return undefined;
    }
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState]);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [hasLocalVideo, isScreenSharing]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
  }, [remoteHasStream]);

  const sendSignal = (payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ ...payload, roomId }));
    }
  };

  const stopScreenShareInternal = async () => {
    const screenStream = screenStreamRef.current;
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);

    const pc = pcRef.current;
    const camTrack = localStreamRef.current?.getVideoTracks?.()[0] || null;
    if (pc) {
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (videoSender) {
        await videoSender.replaceTrack(camTrack).catch(() => {});
      }
    }
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  };

  const resetPeerConnection = () => {
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }
    remotePeerIdRef.current = null;
    pendingIceRef.current = [];
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => remoteStreamRef.current.removeTrack(t));
    }
    setRemoteHasStream(false);
    setRemoteRole("");
    setRemoteMediaState({ audioEnabled: true, videoEnabled: true });
  };

  const cleanupAll = () => {
    closingByUserRef.current = true;
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    resetPeerConnection();
    const ws = wsRef.current;
    if (ws) {
      if (ws.readyState === WebSocket.OPEN && roomId) {
        try {
          ws.send(JSON.stringify({ type: "webrtc:leave", roomId }));
        } catch {
          // ignore
        }
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  useEffect(() => {
    if (!videoAppt || !roomId) return undefined;
    let cancelled = false;
    closingByUserRef.current = false;
    remoteStreamRef.current = new MediaStream();

    const flushPendingIce = async (pc) => {
      const queued = pendingIceRef.current.splice(0);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore stale candidate
        }
      }
    };

    const ensurePeerConnection = (targetPeerId) => {
      if (pcRef.current && remotePeerIdRef.current === targetPeerId) {
        return pcRef.current;
      }
      resetPeerConnection();
      remotePeerIdRef.current = targetPeerId;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      pcRef.current = pc;

      const localStream = localStreamRef.current;
      const activeScreenTrack = screenStreamRef.current?.getVideoTracks?.()[0] || null;

      if (localStream && localStream.getTracks().length > 0) {
        for (const track of localStream.getTracks()) {
          if (track.kind === "video" && activeScreenTrack) {
            pc.addTrack(activeScreenTrack, screenStreamRef.current);
          } else {
            pc.addTrack(track, localStream);
          }
        }
      }

      // Ensure receive-only peers still negotiate audio/video tracks smoothly
      const localHasAudioTrack = Boolean(localStream?.getAudioTracks?.().length);
      const localHasVideoTrack = Boolean(localStream?.getVideoTracks?.().length || activeScreenTrack);
      if (!localHasAudioTrack) {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }
      if (!localHasVideoTrack) {
        pc.addTransceiver("video", { direction: "recvonly" });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && remotePeerIdRef.current) {
          sendSignal({
            type: "webrtc:ice-candidate",
            to: remotePeerIdRef.current,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = remoteStreamRef.current;
        if (!remoteStream) return;
        const incomingTracks = event.streams?.[0]?.getTracks?.() || [event.track];
        for (const track of incomingTracks) {
          if (track && !remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        setRemoteHasStream(true);
      };

      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        const state = pc.connectionState;
        if (state === "connected") {
          setCallState("connected");
          setStatusMessage("Encrypted peer-to-peer call live");
        } else if (state === "connecting") {
          setCallState("negotiating");
          setStatusMessage("Establishing peer connection...");
        } else if (state === "disconnected") {
          setCallState("negotiating");
          setStatusMessage("Connection unstable, reconnecting...");
        } else if (state === "failed") {
          setCallState("error");
          setErrorMsg("Peer-to-peer connection failed. Try rejoining or verify network/TURN settings.");
        }
      };

      return pc;
    };

    const acquireMedia = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setNotice("Browser camera/mic API unavailable — joining in view/listen mode.");
        setHasLocalAudio(false);
        setHasLocalVideo(false);
        setAudioEnabled(false);
        setVideoEnabled(false);
        mediaStateRef.current = { audioEnabled: false, videoEnabled: false };
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        setHasLocalAudio(stream.getAudioTracks().length > 0);
        setHasLocalVideo(stream.getVideoTracks().length > 0);
        setAudioEnabled(true);
        setVideoEnabled(true);
        mediaStateRef.current = { audioEnabled: true, videoEnabled: true };
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        return;
      } catch {
        // Fallback: audio-only (useful when two browsers share one PC webcam on Windows)
      }

      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
        if (cancelled) {
          audioStream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = audioStream;
        setHasLocalAudio(audioStream.getAudioTracks().length > 0);
        setHasLocalVideo(false);
        setAudioEnabled(true);
        setVideoEnabled(false);
        mediaStateRef.current = { audioEnabled: true, videoEnabled: false };
        setNotice("Camera unavailable or busy in another browser — joined with audio only.");
      } catch {
        setHasLocalAudio(false);
        setHasLocalVideo(false);
        setAudioEnabled(false);
        setVideoEnabled(false);
        mediaStateRef.current = { audioEnabled: false, videoEnabled: false };
        setNotice("Camera & mic unavailable or permission denied — joined in view/listen mode.");
      }
    };

    const startSession = async () => {
      await acquireMedia();
      if (cancelled) return;

      let ticket;
      try {
        const res = await api.post("/auth/ws-ticket");
        ticket = res.data?.ticket;
      } catch {
        if (!cancelled) {
          setCallState("error");
          setErrorMsg("Could not authenticate WebRTC signaling session.");
        }
        return;
      }

      if (cancelled || !ticket) return;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        sendSignal({ type: "webrtc:join" });
      };

      ws.onmessage = async (event) => {
        if (cancelled) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg?.type || msg.type === "connected") return;
        if (msg.roomId && msg.roomId !== roomId) return;

        try {
          if (msg.type === "webrtc:error") {
            setCallState("error");
            setErrorMsg(msg.message || "Unable to join video room.");
            return;
          }

          if (msg.type === "webrtc:joined") {
            if (Array.isArray(msg.peers) && msg.peers.length > 0) {
              setRemoteRole(msg.peers[0].role || "");
              setCallState("negotiating");
              setStatusMessage("Participant found, connecting video...");
            } else {
              setCallState("waiting");
              setStatusMessage("Waiting for the other participant to join...");
            }
            sendSignal({ type: "webrtc:media-state", ...mediaStateRef.current });
            return;
          }

          if (msg.type === "webrtc:peer-joined") {
            setRemoteRole(msg.role || "");
            setCallState("negotiating");
            setStatusMessage("Connecting to participant...");
            const pc = ensurePeerConnection(msg.peerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal({
              type: "webrtc:offer",
              to: msg.peerId,
              sdp: pc.localDescription,
            });
            sendSignal({ type: "webrtc:media-state", ...mediaStateRef.current });
            return;
          }

          if (msg.type === "webrtc:offer") {
            setRemoteRole(msg.role || "");
            setCallState("negotiating");
            setStatusMessage("Answering incoming call...");
            const pc = ensurePeerConnection(msg.from);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await flushPendingIce(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({
              type: "webrtc:answer",
              to: msg.from,
              sdp: pc.localDescription,
            });
            sendSignal({ type: "webrtc:media-state", ...mediaStateRef.current });
            return;
          }

          if (msg.type === "webrtc:answer") {
            const pc = pcRef.current;
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await flushPendingIce(pc);
            return;
          }

          if (msg.type === "webrtc:ice-candidate") {
            if (!msg.candidate) return;
            const pc = pcRef.current;
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } else {
              pendingIceRef.current.push(msg.candidate);
            }
            return;
          }

          if (msg.type === "webrtc:media-state") {
            setRemoteMediaState({
              audioEnabled: Boolean(msg.audioEnabled),
              videoEnabled: Boolean(msg.videoEnabled),
            });
            return;
          }

          if (msg.type === "webrtc:peer-left") {
            resetPeerConnection();
            setCallState("waiting");
            setStatusMessage("Participant left. Waiting for them to rejoin...");
          }
        } catch {
          if (!cancelled) {
            setCallState("error");
            setErrorMsg("WebRTC signaling error occurred. Please close and rejoin.");
          }
        }
      };

      ws.onerror = () => {
        if (!cancelled && !closingByUserRef.current) {
          setCallState((prev) => (prev === "connected" ? prev : "error"));
          setErrorMsg((prev) => prev || "WebSocket signaling connection failed.");
        }
      };

      ws.onclose = () => {
        if (!cancelled && !closingByUserRef.current) {
          setCallState((prev) => (prev === "error" ? prev : "error"));
          setErrorMsg((prev) => prev || "Signaling server disconnected.");
        }
      };
    };

    startSession();

    return () => {
      cancelled = true;
      cleanupAll();
    };
  }, [videoAppt?._id, roomId]);

  const toggleAudio = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !audioEnabled;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = next;
    });
    setAudioEnabled(next);
    mediaStateRef.current = { ...mediaStateRef.current, audioEnabled: next };
    sendSignal({ type: "webrtc:media-state", ...mediaStateRef.current });
  };

  const toggleVideo = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !videoEnabled;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = next;
    });
    setVideoEnabled(next);
    mediaStateRef.current = { ...mediaStateRef.current, videoEnabled: next };
    sendSignal({ type: "webrtc:media-state", ...mediaStateRef.current });
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await stopScreenShareInternal();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice("Screen sharing is not supported in this browser.");
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = screenStream;
      setIsScreenSharing(true);

      const pc = pcRef.current;
      if (pc) {
        const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        }
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = screenStream;
      }
      screenTrack.onended = () => {
        stopScreenShareInternal();
      };
    } catch {
      // User cancelled screen picker
    }
  };

  const handleHangUp = () => {
    cleanupAll();
    onClose();
  };

  if (!videoAppt) return null;

  const otherPersonName =
    currentUserRole === "doctor"
      ? videoAppt.patient?.user?.name || "Patient"
      : currentUserRole === "patient"
      ? videoAppt.doctor?.user?.name || "Doctor"
      : `${videoAppt.doctor?.user?.name || "Doctor"} ↔ ${videoAppt.patient?.user?.name || "Patient"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/15 text-teal-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">MediCore WebRTC Consultation</h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    callState === "connected"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : callState === "error"
                      ? "bg-red-500/20 text-red-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {callState === "connected" ? `Live • ${formatDuration(elapsedSeconds)}` : callState}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {otherPersonName} • {videoAppt.timeSlot} • Room: {roomId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleHangUp}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close call"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Notice / Error Strip */}
        {notice && !errorMsg && (
          <div className="border-b border-amber-500/20 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="border-b border-red-500/30 bg-red-500/15 px-5 py-2.5 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Video Stage */}
        <div className="relative h-[420px] w-full bg-slate-950 sm:h-[460px]">
          {remoteHasStream ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-slate-700 bg-slate-800/70 text-slate-400">
                <UserRound className="h-10 w-10" />
              </div>
              <p className="text-sm font-medium text-slate-200">{statusMessage}</p>
              <p className="max-w-sm text-xs text-slate-500">
                Ask the other participant to click <span className="text-slate-300">Join Video</span> on the same appointment.
                Media streams peer-to-peer over encrypted WebRTC.
              </p>
            </div>
          )}

          {/* Remote Media State Badges */}
          {remoteHasStream && (!remoteMediaState.audioEnabled || !remoteMediaState.videoEnabled) && (
            <div className="absolute left-4 top-4 flex items-center gap-2">
              {!remoteMediaState.audioEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-red-300 backdrop-blur">
                  <MicOff className="h-3 w-3" /> Muted
                </span>
              )}
              {!remoteMediaState.videoEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 backdrop-blur">
                  <VideoOff className="h-3 w-3" /> Camera off
                </span>
              )}
            </div>
          )}

          {remoteRole && remoteHasStream && (
            <div className="absolute bottom-4 left-4 rounded-lg bg-slate-900/75 px-2.5 py-1 text-xs font-medium capitalize text-slate-200 backdrop-blur">
              {remoteRole} • {otherPersonName}
            </div>
          )}

          {/* Local Picture-in-Picture */}
          <div className="absolute bottom-4 right-4 h-32 w-44 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-lg sm:h-36 sm:w-52">
            {(hasLocalVideo && videoEnabled) || isScreenSharing ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${isScreenSharing ? "" : "-scale-x-100"}`}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400">
                <VideoOff className="h-5 w-5" />
                <span className="text-[11px]">{hasLocalVideo ? "Camera off" : "No camera"}</span>
              </div>
            )}
            <div className="absolute bottom-1.5 left-2 flex items-center gap-1.5 rounded bg-slate-950/70 px-2 py-0.5 text-[10px] font-medium text-slate-200">
              <span>You {isScreenSharing ? "(Screen)" : ""}</span>
              {!audioEnabled && <MicOff className="h-3 w-3 text-red-400" />}
            </div>
          </div>
        </div>

        {/* Control Bar */}
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 bg-slate-900 px-5 py-4">
          <button
            type="button"
            disabled={!hasLocalAudio}
            onClick={toggleAudio}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition disabled:opacity-40 ${
              audioEnabled
                ? "bg-slate-800 text-white hover:bg-slate-700"
                : "bg-red-500/20 text-red-300 ring-1 ring-red-500/40 hover:bg-red-500/30"
            }`}
          >
            {audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            {audioEnabled ? "Mute" : "Unmute"}
          </button>

          <button
            type="button"
            disabled={!hasLocalVideo}
            onClick={toggleVideo}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition disabled:opacity-40 ${
              videoEnabled
                ? "bg-slate-800 text-white hover:bg-slate-700"
                : "bg-red-500/20 text-red-300 ring-1 ring-red-500/40 hover:bg-red-500/30"
            }`}
          >
            {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            {videoEnabled ? "Stop Video" : "Start Video"}
          </button>

          <button
            type="button"
            disabled={!hasLocalVideo && !isScreenSharing}
            onClick={toggleScreenShare}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition disabled:opacity-40 ${
              isScreenSharing
                ? "bg-teal-600 text-white hover:bg-teal-500"
                : "bg-slate-800 text-white hover:bg-slate-700"
            }`}
          >
            {isScreenSharing ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
            {isScreenSharing ? "Stop Share" : "Share Screen"}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-red-500"
          >
            <PhoneOff className="h-4 w-4" />
            End Call
          </button>
        </div>
      </div>
    </div>
  );
}
