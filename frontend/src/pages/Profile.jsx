import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export default function Profile() {
  const { user, refreshAuth } = useAuth();
  const [accountForm, setAccountForm] = useState({ name: user?.name || "", phone: user?.phone || "" });
  const [patientForm, setPatientForm] = useState({
    dateOfBirth: "",
    gender: "",
    bloodGroup: "",
    address: "",
    emergencyName: "",
    emergencyPhone: "",
    emergencyRelation: "",
    allergiesText: "",
    historyText: "",
  });
  const [doctorId, setDoctorId] = useState("");
  const [doctorVerified, setDoctorVerified] = useState(false);
  const [doctorForm, setDoctorForm] = useState({
    specialization: "",
    qualification: "",
    licenseNumber: "",
    experienceYears: 0,
    consultationFee: 500,
    bio: "",
    isAvailable: true,
    availability: [],
    blockedDates: [],
  });
  const [newBlockedDate, setNewBlockedDate] = useState("");
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [leaveWarning, setLeaveWarning] = useState([]);
  const [saving, setSaving] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [pwFeedback, setPwFeedback] = useState({ type: "", text: "" });
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    setAccountForm({ name: user?.name || "", phone: user?.phone || "" });
    if (user?.role === "patient") {
      api
        .get("/patients/me")
        .then((res) => {
          const p = res.data;
          setPatientForm({
            dateOfBirth: p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : "",
            gender: p.gender || "",
            bloodGroup: p.bloodGroup || "",
            address: p.address || "",
            emergencyName: p.emergencyContact?.name || "",
            emergencyPhone: p.emergencyContact?.phone || "",
            emergencyRelation: p.emergencyContact?.relation || "",
            allergiesText: (p.allergies || []).join(", "),
            historyText: (p.medicalHistory || []).join(", "),
          });
        })
        .catch(() => {});
    } else if (user?.role === "doctor") {
      api
        .get("/doctors/me")
        .then((res) => {
          const d = res.data;
          setDoctorId(d._id);
          setDoctorVerified(Boolean(d.isVerified));
          setDoctorForm({
            specialization: d.specialization || "",
            qualification: d.qualification || "",
            licenseNumber: d.licenseNumber || "",
            experienceYears: d.experienceYears || 0,
            consultationFee: d.consultationFee ?? 500,
            bio: d.bio || "",
            isAvailable: d.isAvailable !== false,
            availability: d.availability || [],
            blockedDates: d.blockedDates || [],
          });
        })
        .catch(() => {});
    }
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: "", text: "" });
    try {
      await api.put("/auth/me", accountForm);

      if (user?.role === "patient") {
        await api.put("/patients/me", {
          dateOfBirth: patientForm.dateOfBirth || undefined,
          gender: patientForm.gender || undefined,
          bloodGroup: patientForm.bloodGroup || undefined,
          address: patientForm.address,
          emergencyContact: {
            name: patientForm.emergencyName,
            phone: patientForm.emergencyPhone,
            relation: patientForm.emergencyRelation,
          },
          allergies: patientForm.allergiesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          medicalHistory: patientForm.historyText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        });
      } else if (user?.role === "doctor" && doctorId) {
        const doctorPayload = {
          qualification: doctorForm.qualification,
          experienceYears: Number(doctorForm.experienceYears),
          bio: doctorForm.bio,
          isAvailable: doctorForm.isAvailable,
          availability: doctorForm.availability,
          blockedDates: doctorForm.blockedDates,
        };
        if (!doctorVerified) {
          doctorPayload.specialization = doctorForm.specialization;
          doctorPayload.licenseNumber = doctorForm.licenseNumber;
          doctorPayload.consultationFee = Number(doctorForm.consultationFee);
        }
        const doctorRes = await api.put(`/doctors/${doctorId}`, doctorPayload);
        setLeaveWarning(doctorRes.data?.leaveConflicts || []);
      }

      await refreshAuth();
      setFeedback({ type: "success", text: "Profile updated successfully." });
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to update profile." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500">Manage your account details and role-specific information.</p>
      </div>

      {feedback.text && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm ${
            feedback.type === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {leaveWarning.length > 0 && (
        <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Leave Conflict Alert — Patients Notified</p>
          <p className="text-xs">
            Booked appointments exist on the newly blocked date(s). Affected patients and Administrators have been sent a notification to reschedule:
          </p>
          <ul className="list-disc pl-5 text-xs">
            {leaveWarning.map((c) => (
              <li key={c.date}>
                <span className="font-semibold">{c.date}</span>: {c.count} booked patient(s) ({c.patients.join(", ")})
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Full Name</label>
            <input
              required
              value={accountForm.name}
              onChange={(e) => setAccountForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Phone</label>
            <input
              value={accountForm.phone}
              onChange={(e) => setAccountForm((p) => ({ ...p, phone: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {user?.role === "patient" && (
          <div className="space-y-4 border-t border-slate-100 pt-5">
            <h2 className="font-semibold text-slate-900">Patient Medical Details</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Date of Birth</label>
                <input
                  type="date"
                  value={patientForm.dateOfBirth}
                  onChange={(e) => setPatientForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Gender</label>
                <select
                  value={patientForm.gender}
                  onChange={(e) => setPatientForm((p) => ({ ...p, gender: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Blood Group</label>
                <select
                  value={patientForm.bloodGroup}
                  onChange={(e) => setPatientForm((p) => ({ ...p, bloodGroup: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
              <input
                value={patientForm.address}
                onChange={(e) => setPatientForm((p) => ({ ...p, address: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Emergency Contact Name</label>
                <input
                  value={patientForm.emergencyName}
                  onChange={(e) => setPatientForm((p) => ({ ...p, emergencyName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Emergency Phone</label>
                <input
                  value={patientForm.emergencyPhone}
                  onChange={(e) => setPatientForm((p) => ({ ...p, emergencyPhone: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Relation</label>
                <input
                  value={patientForm.emergencyRelation}
                  onChange={(e) => setPatientForm((p) => ({ ...p, emergencyRelation: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Self-Reported Allergies (comma-separated)
                </label>
                <input
                  value={patientForm.allergiesText}
                  onChange={(e) => setPatientForm((p) => ({ ...p, allergiesText: e.target.value }))}
                  placeholder="Penicillin, Peanuts"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Self-Reported Past Conditions (comma-separated)
                </label>
                <input
                  value={patientForm.historyText}
                  onChange={(e) => setPatientForm((p) => ({ ...p, historyText: e.target.value }))}
                  placeholder="Asthma, Hypertension"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {user?.role === "doctor" && (
          <div className="space-y-4 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Doctor Profile & Schedule</h2>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={doctorForm.isAvailable}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, isAvailable: e.target.checked }))}
                  className="rounded border-slate-300 text-teal-600"
                />
                Available for Bookings
              </label>
            </div>

            {doctorVerified && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Specialization, medical license number, and consultation fee are locked after verification. Contact an Administrator to update them.
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Specialization {doctorVerified ? "(Admin Managed)" : ""}
                </label>
                <input
                  required
                  disabled={doctorVerified}
                  value={doctorForm.specialization}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, specialization: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Medical License / Reg. No. {doctorVerified ? "(Admin Managed)" : ""}
                </label>
                <input
                  disabled={doctorVerified}
                  value={doctorForm.licenseNumber}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, licenseNumber: e.target.value }))}
                  placeholder="e.g., TCMC-12345"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Qualification</label>
                <input
                  value={doctorForm.qualification}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, qualification: e.target.value }))}
                  placeholder="MBBS, MD"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Experience (Years)</label>
                <input
                  type="number"
                  min={0}
                  value={doctorForm.experienceYears}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, experienceYears: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Consultation Fee (₹) {doctorVerified ? "(Admin Managed)" : ""}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  disabled={doctorVerified}
                  value={doctorForm.consultationFee}
                  onChange={(e) => setDoctorForm((p) => ({ ...p, consultationFee: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Bio</label>
              <textarea
                rows={2}
                value={doctorForm.bio}
                onChange={(e) => setDoctorForm((p) => ({ ...p, bio: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">Weekly Availability</label>
                <button
                  type="button"
                  onClick={() =>
                    setDoctorForm((p) => ({
                      ...p,
                      availability: [...p.availability, { day: "Monday", startTime: "09:00", endTime: "13:00" }],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Slot
                </button>
              </div>
              {doctorForm.availability.map((slot, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-4">
                  <select
                    value={slot.day}
                    onChange={(e) =>
                      setDoctorForm((p) => ({
                        ...p,
                        availability: p.availability.map((s, i) => (i === idx ? { ...s, day: e.target.value } : s)),
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={slot.startTime}
                    onChange={(e) =>
                      setDoctorForm((p) => ({
                        ...p,
                        availability: p.availability.map((s, i) => (i === idx ? { ...s, startTime: e.target.value } : s)),
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <input
                    type="time"
                    value={slot.endTime}
                    onChange={(e) =>
                      setDoctorForm((p) => ({
                        ...p,
                        availability: p.availability.map((s, i) => (i === idx ? { ...s, endTime: e.target.value } : s)),
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDoctorForm((p) => ({
                        ...p,
                        availability: p.availability.filter((_, i) => i !== idx),
                      }))
                    }
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 py-1.5 text-slate-500 hover:bg-slate-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              <label className="block text-xs font-medium text-slate-600">Leave / Blocked Dates</label>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newBlockedDate}
                  onChange={(e) => setNewBlockedDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newBlockedDate && !doctorForm.blockedDates.includes(newBlockedDate)) {
                      setDoctorForm((p) => ({ ...p, blockedDates: [...p.blockedDates, newBlockedDate] }));
                      setNewBlockedDate("");
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Block Date
                </button>
              </div>
              {doctorForm.blockedDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {doctorForm.blockedDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs text-amber-800"
                    >
                      {d}
                      <button
                        type="button"
                        onClick={() =>
                          setDoctorForm((p) => ({ ...p, blockedDates: p.blockedDates.filter((x) => x !== d) }))
                        }
                        className="font-bold text-amber-900"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setPwFeedback({ type: "", text: "" });
          if (pwForm.newPassword !== pwForm.confirmPassword) {
            setPwFeedback({ type: "error", text: "New passwords do not match." });
            return;
          }
          setSavingPw(true);
          try {
            await api.put("/auth/change-password", {
              currentPassword: pwForm.currentPassword,
              newPassword: pwForm.newPassword,
            });
            setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
            setPwFeedback({ type: "success", text: "Password changed successfully." });
          } catch (err) {
            setPwFeedback({ type: "error", text: err.response?.data?.message || "Could not change password." });
          } finally {
            setSavingPw(false);
          }
        }}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div>
          <h2 className="font-semibold text-slate-900">Change Password</h2>
          <p className="text-xs text-slate-500">Update your account password without signing out.</p>
        </div>
        {pwFeedback.text && (
          <div
            className={`rounded-lg px-4 py-2 text-xs ${
              pwFeedback.type === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {pwFeedback.text}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Current Password</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingPw}
          className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {savingPw ? "Updating..." : "Update Password"}
        </button>
      </form>
    </div>
  );
}
