/**
 * Pure-Node zero-dependency PDF 1.4 document builder for prescriptions and invoice receipts.
 */

const sanitizePdfText = (value = "") =>
    String(value)
        .replace(/₹/g, "Rs. ")
        .replace(/—|–/g, "-")
        .replace(/[‘’]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/•/g, "*")
        .replace(/\t/g, "  ")
        .replace(/[^\x20-\x7E]/g, " ")
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");

const wrapLine = (text, maxChars = 84) => {
    const paragraphs = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const allLines = [];

    for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean);
        if (words.length === 0) {
            allLines.push("");
            continue;
        }
        let current = "";
        for (const word of words) {
            if (word.length > maxChars) {
                if (current) {
                    allLines.push(current);
                    current = "";
                }
                for (let i = 0; i < word.length; i += maxChars) {
                    allLines.push(word.slice(i, i + maxChars));
                }
                continue;
            }
            const candidate = current ? `${current} ${word}` : word;
            if (candidate.length <= maxChars) {
                current = candidate;
            } else {
                if (current) allLines.push(current);
                current = word;
            }
        }
        if (current) allLines.push(current);
    }

    return allLines.length > 0 ? allLines : [""];
};

const buildPdfFromLines = (title, lines) => {
    const wrapped = [];
    wrapped.push({ text: title, bold: true, size: 15 });
    wrapped.push({ text: "MediCore AI - Smart Hospital Management & Patient CRM", bold: false, size: 9 });
    wrapped.push({ text: "-".repeat(78), bold: false, size: 9 });

    for (const line of lines) {
        if (typeof line === "string") {
            for (const w of wrapLine(line)) {
                wrapped.push({ text: w, bold: false, size: 10 });
            }
        } else {
            for (const w of wrapLine(line.text || "", line.maxChars || 84)) {
                wrapped.push({ text: w, bold: Boolean(line.bold), size: line.size || 10 });
            }
        }
    }

    // Paginate dynamically based on actual line heights to prevent bottom clipping
    const topY = 760;
    const bottomY = 50;
    const pages = [];
    let currentPage = [];
    let y = topY;

    for (const item of wrapped) {
        const lineHeight = item.size >= 14 ? 20 : 15;
        if (y - lineHeight < bottomY && currentPage.length > 0) {
            pages.push(currentPage);
            currentPage = [];
            y = topY;
        }
        currentPage.push({ ...item, y });
        y -= lineHeight;
    }
    if (currentPage.length > 0 || pages.length === 0) {
        pages.push(currentPage);
    }

    const objects = [];
    const addObj = (body) => {
        objects.push(body);
        return objects.length;
    };

    const fontRegularId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const fontBoldId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    const pagesPlaceholderIndex = addObj("");
    const pageIds = [];

    for (const pageLines of pages) {
        const streamOps = ["BT"];
        for (const item of pageLines) {
            const fontRef = item.bold ? "/F2" : "/F1";
            streamOps.push(`${fontRef} ${item.size} Tf`);
            streamOps.push(`1 0 0 1 45 ${item.y} Tm`);
            streamOps.push(`(${sanitizePdfText(item.text)}) Tj`);
        }
        streamOps.push("ET");
        const streamStr = streamOps.join("\n");
        const contentId = addObj(`<< /Length ${Buffer.byteLength(streamStr, "utf8")} >>\nstream\n${streamStr}\nendstream`);
        const pageId = addObj(
            `<< /Type /Page /Parent ${pagesPlaceholderIndex} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
        );
        pageIds.push(pageId);
    }

    objects[pagesPlaceholderIndex - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesPlaceholderIndex} 0 R >>`);

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (let i = 0; i < objects.length; i += 1) {
        offsets.push(Buffer.byteLength(pdf, "utf8"));
        pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, "utf8");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) {
        pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, "utf8");
};

const generatePrescriptionPdf = (record) => {
    const patientName = record.patient?.user?.name || "Patient";
    const patientEmail = record.patient?.user?.email || "";
    const doctorName = record.doctor?.user?.name || "Doctor";
    const dateStr = record.createdAt ? new Date(record.createdAt).toLocaleDateString() : new Date().toLocaleDateString();

    const lines = [
        { text: `Record ID: ${record._id}`, bold: true },
        `Date: ${dateStr}`,
        `Patient: ${patientName}${patientEmail ? ` (${patientEmail})` : ""}`,
        `Attending Doctor: ${doctorName}`,
        "",
        { text: "Diagnosis", bold: true, size: 11 },
        record.diagnosis || "-",
        "",
        { text: "Symptoms", bold: true, size: 11 },
        Array.isArray(record.symptoms) && record.symptoms.length > 0 ? record.symptoms.join(", ") : "None recorded",
        "",
        { text: "Prescriptions (Rx)", bold: true, size: 11 },
    ];

    if (Array.isArray(record.prescriptions) && record.prescriptions.length > 0) {
        record.prescriptions.forEach((p, idx) => {
            lines.push(
                `${idx + 1}. ${p.medication} | Dosage: ${p.dosage} | Frequency: ${p.frequency || "-"} | Duration: ${p.duration || "-"}`
            );
        });
    } else {
        lines.push("No medications prescribed.");
    }

    if (Array.isArray(record.labReports) && record.labReports.length > 0) {
        lines.push("", { text: "Lab Reports", bold: true, size: 11 });
        record.labReports.forEach((lab, idx) => {
            const sourceTag = lab.uploadedBy === "patient" ? " [Patient Uploaded]" : "";
            lines.push(`${idx + 1}. ${lab.title}${sourceTag}${lab.notes ? ` - ${lab.notes}` : ""}`);
        });
    }

    if (record.notes) {
        lines.push("", { text: "Clinical Notes & Follow-up Advice", bold: true, size: 11 }, record.notes);
    }

    lines.push("", "-".repeat(78), "Generated electronically by MediCore AI EMR System.");
    return buildPdfFromLines("MEDICAL RECORD & PRESCRIPTION", lines);
};

const generateInvoicePdf = (invoice) => {
    const patientName = invoice.patient?.user?.name || "Patient";
    const patientEmail = invoice.patient?.user?.email || "";
    const createdStr = invoice.createdAt ? new Date(invoice.createdAt).toLocaleDateString() : new Date().toLocaleDateString();

    const lines = [
        { text: `Invoice #: ${invoice.invoiceNumber || String(invoice._id).slice(-8).toUpperCase()}`, bold: true },
        `Issued Date: ${createdStr}`,
        `Patient: ${patientName}${patientEmail ? ` (${patientEmail})` : ""}`,
        `Status: ${String(invoice.status || "unpaid").toUpperCase()}`,
    ];

    if (invoice.status === "paid" || invoice.status === "refunded") {
        lines.push(`Payment Method: ${String(invoice.paymentMethod || "online").toUpperCase()}`);
        if (invoice.paymentRef) {
            lines.push(`Transaction Ref: ${invoice.paymentRef}`);
        }
        if (invoice.paidAt) {
            lines.push(`Paid At: ${new Date(invoice.paidAt).toLocaleString()}`);
        }
    }
    if (invoice.status === "refunded") {
        if (invoice.refundRef) {
            lines.push(`Refund Ref: ${invoice.refundRef}`);
        }
        if (invoice.refundedAt) {
            lines.push(`Refunded At: ${new Date(invoice.refundedAt).toLocaleString()}`);
        }
    }

    lines.push("", { text: "Itemized Charges", bold: true, size: 11 });
    (invoice.items || []).forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.description}  ---  Rs. ${item.amount}`);
    });

    lines.push("", "-".repeat(78), { text: `Total Amount: Rs. ${invoice.totalAmount}`, bold: true, size: 12 });
    lines.push("", "Thank you for choosing MediCore AI Hospital.");
    return buildPdfFromLines("HOSPITAL INVOICE & PAYMENT RECEIPT", lines);
};

module.exports = { generatePrescriptionPdf, generateInvoicePdf };
