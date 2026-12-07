const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authmiddleware");

// Protect all GI routes
router.use(authenticateToken);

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

// ==========================================
// GI STATIC ROUTES
// ==========================================

router.post("/", createGI);

router.get("/customers", getAllGICustomers);

router.post("/payment", recordGIPayment);

router.get("/history", getGIHistory);

router.get("/statistics", getGIStatistics);

// ==========================================
// DELETE CAPTCHA
// MUST BE BEFORE /:id
// ==========================================

router.get(
    "/delete-captcha",
    createDeleteCaptcha
);

// ==========================================
// GI ACCOUNT EDIT ROUTES
// ==========================================

router.get("/:id", getGIAccountById);

router.put("/:id", updateGIAccount);

// ==========================================
// DELETE GI ACCOUNT
// ==========================================

router.delete("/:id", deleteGIAccount);

module.exports = router;