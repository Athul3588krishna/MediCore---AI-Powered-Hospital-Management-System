const express = require("express");
const { createInvoice, getInvoices, payInvoice, cancelInvoice, downloadInvoicePdf } = require("../controllers/invoiceController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.post("/", authorize("admin"), createInvoice);
router.get("/", getInvoices);
router.get("/:id/pdf", downloadInvoicePdf);
router.patch("/:id/pay", payInvoice);
router.patch("/:id/cancel", authorize("admin"), cancelInvoice);

module.exports = router;
