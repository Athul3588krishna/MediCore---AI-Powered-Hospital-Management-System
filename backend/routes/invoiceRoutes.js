const express = require("express");
const { createInvoice, getInvoices, payInvoice } = require("../controllers/invoiceController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.post("/", authorize("admin", "doctor"), createInvoice);
router.get("/", getInvoices);
router.patch("/:id/pay", payInvoice);

module.exports = router;
