const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authmiddleware");

const {
    createGI,
    getAllGICustomers,
    recordGIPayment,
    getGIHistory,
    getGIStatistics,
    getGIAccountById,
    updateGIAccount,
    deleteGIAccount
} = require("../controllers/giController");

const { createDeleteCaptcha } = require("../utils/deleteCaptcha");

// Protect all GI routes
router.use(authenticateToken);
// ==========================================
// EDIT GI ACCOUNT
// ==========================================

// Fetch individual GI account details
router.get("/:id", getGIAccountById);

// Update GI account details
router.put("/:id", updateGIAccount);

// GI operations
router.post("/", createGI);
router.get("/customers", getAllGICustomers);
router.post("/payment", recordGIPayment);
router.get("/history", getGIHistory);
router.get("/statistics", getGIStatistics);

// Delete CAPTCHA
router.get("/delete-captcha", createDeleteCaptcha);

// Delete GI account
router.delete("/:id", deleteGIAccount);

module.exports = router;