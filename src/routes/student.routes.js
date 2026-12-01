import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import {
  getPublicStudents,
  getAllStudentsAdmin,
  getMyPortfolio,
  saveMyPortfolio,
  updateStudentApprovalStatus,
  getStudentBySlug,
  createStudent,
  updateStudent,
  deleteStudentPhoto,
  deleteStudentCover,
  deleteStudent,
  updateStudentSerial,
  bulkUpdateSerials,
  getStudentsSitemapXml,
} from "../controllers/student.controller.js";
import { verifyToken, isSuperAdmin, optionalAuth } from "../middlewares/auth.middleware.js";

const router = express.Router();

const uploadDir = path.resolve("uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

const upload = multer({
  dest: "uploads/",
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const isImageMime = file.mimetype && file.mimetype.startsWith("image/");
    if (isImageMime || ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only image files (JPG, PNG, WebP, GIF, AVIF) are allowed"));
    }
  },
});

const uploadStudentImages = (req, res, next) => {
  const middleware = upload.fields([
    { name: "photo", maxCount: 1 },
    { name: "cover", maxCount: 1 },
  ]);
  middleware(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Failed to process uploaded image",
      });
    }
    next();
  });
};

// 1. Public student directory for About page & dynamic XML sitemap
router.get("/", getPublicStudents);
router.get("/sitemap.xml", getStudentsSitemapXml);

// 2. Super Admin full management list
router.get("/admin/all", verifyToken, isSuperAdmin, getAllStudentsAdmin);

// 3. Student Self-Service Endpoints (for logged-in students with matching studentId)
router.get("/me", verifyToken, getMyPortfolio);
router.put("/me", verifyToken, uploadStudentImages, saveMyPortfolio);

// 4. Super Admin Approval Endpoint (Accept / Approve / Reject for About page)
router.put("/:id/approval", verifyToken, isSuperAdmin, updateStudentApprovalStatus);

// 4b. Super Admin Serial & Reordering Endpoints
router.put("/admin/reorder", verifyToken, isSuperAdmin, bulkUpdateSerials);
router.put("/:id/serial", verifyToken, isSuperAdmin, updateStudentSerial);

// 5. Portfolio lookup by unique slug (e.g., /mohseen-molla)
router.get("/slug/:slug", optionalAuth, getStudentBySlug);

// 6. Super Admin direct create
router.post("/", verifyToken, isSuperAdmin, uploadStudentImages, createStudent);

// 7. Update student portfolio (Super Admin OR student with matching studentId)
router.put("/:id", verifyToken, uploadStudentImages, updateStudent);

// 8. Delete photo/cover (Super Admin OR student with matching studentId)
router.delete("/:id/photo", verifyToken, deleteStudentPhoto);
router.delete("/:id/cover", verifyToken, deleteStudentCover);

// 9. Permanently delete student portfolio (Super Admin only)
router.delete("/:id", verifyToken, isSuperAdmin, deleteStudent);

export default router;
