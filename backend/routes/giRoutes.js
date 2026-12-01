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

// ==========================================
// GI STATIC ROUTES
// ==========================================

// CREATE NEW GI ACCOUNT
router.post("/", createGI);

router.get("/customers", getAllGICustomers);

router.post("/payment", recordGIPayment);

router.get("/history", getGIHistory);

router.get("/statistics", getGIStatistics);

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