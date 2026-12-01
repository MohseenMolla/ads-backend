import fs from "fs";
import path from "path";
import Student from "../models/Student.js";
import cloudinary from "../config/cloudinary.js";

// Reserved root paths that must not be claimed as a student portfolio slug
const RESERVED_SLUGS = new Set([
  "about",
  "admin",
  "ai-chat",
  "api",
  "assets",
  "cgpa-calculator",
  "change-password",
  "class",
  "clp",
  "clpf",
  "course",
  "data",
  "datasciencef",
  "drive",
  "english",
  "englishf",
  "exam",
  "examf",
  "fourtclass",
  "gub-calculator",
  "gub-cgpa-calculator",
  "health",
  "labwep",
  "linear",
  "linearf",
  "login",
  "profile",
  "pythonlab",
  "robots.txt",
  "signup",
  "sitemap.xml",
  "student",
  "student-portal",
  "ads203",
  "ads203f",
  "ads204",
  "ads204f",
  "ads205",
  "ads205f",
  "ads206",
  "ads206f",
  "ads211",
  "ads211f",
  "ads213",
  "ads213m",
  "ads214",
  "ads214m",
  "ads216",
  "ads216m",
  "ads217",
  "ads217m",
  "ads218",
  "ads218m",
  "ads219",
  "ads219f",
  "ads417",
  "ads417m",
  "ged201",
  "ged201f",
  "ged203",
  "ged203f",
  "mat201",
  "mat201f",
]);

const ALLOWED_THEMES = new Set(["indigo", "cyan", "emerald", "violet", "amber", "rose"]);

const SOCIAL_KEYS = [
  "github",
  "linkedin",
  "facebook",
  "instagram",
  "twitter",
  "youtube",
  "kaggle",
  "portfolio",
  "whatsapp",
  "telegram",
];

/**
 * Convert arbitrary text into a clean lowercase URL slug (e.g. "Mohseen Molla" -> "mohseen-molla").
 */
const slugify = (value = "") =>
  String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/^\/+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * Safely parse a JSON string or return an already-parsed value.
 */
const parseMaybeJson = (value, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

/**
 * Parse a string array coming from either JSON array or comma-separated string.
 */
const parseStringList = (value) => {
  if (value === undefined || value === null) return undefined;
  const parsed = parseMaybeJson(value, null);
  const rawList = Array.isArray(parsed)
    ? parsed
    : typeof value === "string"
    ? value.split(",")
    : [];

  return rawList
    .map((item) => String(item || "").trim())
    .filter(Boolean);
};

const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return String(value).toLowerCase() === "true";
};

const normalizeSocialLinks = (raw) => {
  const parsed = parseMaybeJson(raw, {});
  const source = parsed && typeof parsed === "object" ? parsed : {};
  const normalized = {};
  for (const key of SOCIAL_KEYS) {
    normalized[key] = typeof source[key] === "string" ? source[key].trim() : "";
  }
  return normalized;
};

const normalizeCustomLinks = (raw) => {
  const parsed = parseMaybeJson(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => ({
      label: String(item?.label || "").trim(),
      url: String(item?.url || "").trim(),
    }))
    .filter((item) => item.label && item.url);
};

const normalizeProjects = (raw) => {
  const parsed = parseMaybeJson(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((proj) => {
      const techStack = Array.isArray(proj?.techStack)
        ? proj.techStack.map((t) => String(t || "").trim()).filter(Boolean)
        : typeof proj?.techStack === "string"
        ? proj.techStack
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      return {
        title: String(proj?.title || "").trim(),
        tag: String(proj?.tag || "Project").trim() || "Project",
        description: String(proj?.description || "").trim(),
        techStack,
        liveUrl: String(proj?.liveUrl || "").trim(),
        repoUrl: String(proj?.repoUrl || "").trim(),
      };
    })
    .filter((proj) => proj.title);
};

const normalizeAchievements = (raw) => {
  const parsed = parseMaybeJson(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((ach) => ({
      title: String(ach?.title || "").trim(),
      subtitle: String(ach?.subtitle || "").trim(),
      year: String(ach?.year || "").trim(),
    }))
    .filter((ach) => ach.title);
};

/**
 * Upload an image file from multer temp storage to Cloudinary and remove the temp file.
 */
const uploadImageToCloudinary = async (file, prefix) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  const baseName = slugify(path.basename(file.originalname || "image", ext)) || "student";
  const result = await cloudinary.uploader.upload(file.path, {
    folder: "ads251/students",
    resource_type: "image",
    public_id: `${prefix}_${baseName}_${Date.now()}`,
    use_filename: true,
    unique_filename: false,
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
};

const destroyCloudinaryAsset = async (publicId) => {
  if (!publicId) return;
  await cloudinary.uploader
    .destroy(publicId, { resource_type: "image" })
    .catch(() => {});
};

const cleanupTempFiles = (filesObj) => {
  if (!filesObj || typeof filesObj !== "object") return;
  for (const fieldFiles of Object.values(filesObj)) {
    if (!Array.isArray(fieldFiles)) continue;
    for (const file of fieldFiles) {
      if (file?.path && fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // Ignore temp cleanup failure
        }
      }
    }
  }
};

/**
 * Resolve a collision-free, non-reserved slug.
 * When customSlugProvided is true, rejects reserved or already-taken slugs with a descriptive error.
 */
const resolveUniqueSlug = async ({ name, customSlug, studentId, excludeId = null }) => {
  const hasCustomSlug = typeof customSlug === "string" && customSlug.trim().length > 0;
  let baseSlug = hasCustomSlug ? slugify(customSlug) : slugify(name);

  if (!baseSlug) {
    baseSlug = `student-${slugify(studentId) || Date.now()}`;
  }

  if (RESERVED_SLUGS.has(baseSlug)) {
    if (hasCustomSlug) {
      const err = new Error(`Slug "/${baseSlug}" is reserved by the application. Please choose another slug.`);
      err.statusCode = 400;
      throw err;
    }
    baseSlug = `${baseSlug}-251`;
  }

  const findConflict = async (candidate) => {
    const query = { slug: candidate };
    if (excludeId) query._id = { $ne: excludeId };
    return Student.exists(query);
  };

  if (hasCustomSlug) {
    const exists = await findConflict(baseSlug);
    if (exists) {
      const err = new Error(`Slug "/${baseSlug}" is already assigned to another student.`);
      err.statusCode = 400;
      throw err;
    }
    return baseSlug;
  }

  let candidate = baseSlug;
  let counter = 2;
  while (RESERVED_SLUGS.has(candidate) || (await findConflict(candidate))) {
    candidate = `${baseSlug}-${counter}`;
    counter += 1;
  }

  return candidate;
};

// @desc    Get all published & approved students for the public About directory
// @route   GET /api/students
export const getPublicStudents = async (req, res) => {
  try {
    const { search, featured } = req.query;
    // Only show published AND approved students on the public About page
    const query = {
      isPublished: true,
      approvalStatus: { $in: ["approved", null] },
    };

    if (featured === "true") {
      query.isFeatured = true;
    }

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim(), "i");
      query.$or = [
        { name: regex },
        { studentId: regex },
        { headline: regex },
        { roleBadge: regex },
        { skills: regex },
      ];
    }

    const students = await Student.find(query)
      .sort({ displayOrder: 1, createdAt: 1 })
      .lean();

    res.status(200).json({
      success: true,
      count: students.length,
      data: students,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get the logged-in student's personal portfolio by their matching studentId
// @route   GET /api/students/me
export const getMyPortfolio = async (req, res) => {
  try {
    const studentId = req.user?.studentId;
    if (!studentId) {
      return res.status(400).json({ success: false, message: "Logged in user has no student ID" });
    }

    const trimmedId = String(studentId).trim();
    const student = await Student.findOne({ studentId: trimmedId });

    res.status(200).json({
      success: true,
      data: student || null,
      userStudentId: trimmedId,
      userName: req.user.name,
      userRole: req.user.role,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create or update the logged-in student's own portfolio matching their studentId
// @route   PUT /api/students/me
export const saveMyPortfolio = async (req, res) => {
  try {
    const userStudentId = req.user?.studentId;
    if (!userStudentId) {
      return res.status(400).json({ success: false, message: "Logged in user has no student ID" });
    }

    const isSuperAdmin = req.user.role === "superadmin";
    const trimmedId = String(userStudentId).trim();

    let student = await Student.findOne({ studentId: trimmedId });

    const {
      name,
      slug: requestedSlug,
      batch,
      department,
      university,
      headline,
      roleBadge,
      shortBio,
      about,
      photoUrl: bodyPhotoUrl,
      coverUrl: bodyCoverUrl,
      removePhoto,
      removeCover,
      email,
      phone,
      location,
      bloodGroup,
      skills,
      interests,
      socialLinks,
      customLinks,
      projects,
      achievements,
      accentTheme,
    } = req.body;

    if (!student) {
      // Create a brand new student portfolio for this matching studentId
      const studentName = (name && String(name).trim()) || req.user.name || "Student";
      const resolvedSlug = await resolveUniqueSlug({
        name: studentName,
        customSlug: requestedSlug,
        studentId: trimmedId,
      });

      let photoUrl = typeof bodyPhotoUrl === "string" ? bodyPhotoUrl.trim() : "";
      let photoPublicId = "";
      let coverUrl = typeof bodyCoverUrl === "string" ? bodyCoverUrl.trim() : "";
      let coverPublicId = "";

      const photoFile = req.files?.photo?.[0];
      if (photoFile) {
        const uploadedPhoto = await uploadImageToCloudinary(photoFile, `student_${resolvedSlug}`);
        photoUrl = uploadedPhoto.url;
        photoPublicId = uploadedPhoto.publicId;
      }

      const coverFile = req.files?.cover?.[0];
      if (coverFile) {
        const uploadedCover = await uploadImageToCloudinary(coverFile, `cover_${resolvedSlug}`);
        coverUrl = uploadedCover.url;
        coverPublicId = uploadedCover.publicId;
      }

      const approvalStatus = isSuperAdmin ? "approved" : "pending";

      student = await Student.create({
        name: studentName,
        slug: resolvedSlug,
        studentId: trimmedId,
        userId: req.user._id,
        batch: batch ? String(batch).trim() : "ADS 251",
        department: department
          ? String(department).trim()
          : "Department of Artificial Intelligence & Data Science",
        university: university ? String(university).trim() : "Green University of Bangladesh",
        headline: headline ? String(headline).trim() : "",
        roleBadge: roleBadge ? String(roleBadge).trim() : "ADS 251 Scholar",
        shortBio: shortBio ? String(shortBio).trim() : "",
        about: about ? String(about).trim() : "",
        photoUrl,
        photoPublicId,
        coverUrl,
        coverPublicId,
        email: email && String(email).trim()
          ? String(email).trim()
          : `${trimmedId}@student.green.ac.bd`,
        phone: phone ? String(phone).trim() : "",
        location: location !== undefined ? String(location).trim() : "",
        bloodGroup: bloodGroup ? String(bloodGroup).trim() : "",
        skills: parseStringList(skills) || [],
        interests: parseStringList(interests) || [],
        socialLinks: normalizeSocialLinks(socialLinks),
        customLinks: normalizeCustomLinks(customLinks),
        projects: normalizeProjects(projects),
        achievements: normalizeAchievements(achievements),
        accentTheme: "emerald",
        approvalStatus,
        isFeatured: false,
        isPublished: true,
        displayOrder: 0,
      });

      return res.status(201).json({
        success: true,
        message: isSuperAdmin
          ? `Portfolio created at /${student.slug}`
          : `Portfolio submitted! It will appear on the About page once accepted by Super Admin.`,
        data: student,
      });
    }

    // Existing student portfolio with matching studentId: update details
    if (name !== undefined && String(name).trim()) {
      student.name = String(name).trim();
    }

    if (requestedSlug !== undefined && String(requestedSlug).trim() !== "") {
      student.slug = await resolveUniqueSlug({
        name: student.name,
        customSlug: requestedSlug,
        studentId: trimmedId,
        excludeId: student._id,
      });
    }

    // Handle photo
    const photoFile = req.files?.photo?.[0];
    if (photoFile) {
      const uploadedPhoto = await uploadImageToCloudinary(photoFile, `student_${student.slug}`);
      await destroyCloudinaryAsset(student.photoPublicId);
      student.photoUrl = uploadedPhoto.url;
      student.photoPublicId = uploadedPhoto.publicId;
    } else if (parseBoolean(removePhoto, false)) {
      await destroyCloudinaryAsset(student.photoPublicId);
      student.photoUrl = "";
      student.photoPublicId = "";
    } else if (bodyPhotoUrl !== undefined) {
      const nextUrl = String(bodyPhotoUrl).trim();
      if (nextUrl !== student.photoUrl) {
        if (!nextUrl) {
          await destroyCloudinaryAsset(student.photoPublicId);
          student.photoPublicId = "";
        }
        student.photoUrl = nextUrl;
      }
    }

    // Handle cover
    const coverFile = req.files?.cover?.[0];
    if (coverFile) {
      const uploadedCover = await uploadImageToCloudinary(coverFile, `cover_${student.slug}`);
      await destroyCloudinaryAsset(student.coverPublicId);
      student.coverUrl = uploadedCover.url;
      student.coverPublicId = uploadedCover.publicId;
    } else if (parseBoolean(removeCover, false)) {
      await destroyCloudinaryAsset(student.coverPublicId);
      student.coverUrl = "";
      student.coverPublicId = "";
    } else if (bodyCoverUrl !== undefined) {
      const nextCover = String(bodyCoverUrl).trim();
      if (nextCover !== student.coverUrl) {
        if (!nextCover) {
          await destroyCloudinaryAsset(student.coverPublicId);
          student.coverPublicId = "";
        }
        student.coverUrl = nextCover;
      }
    }

    if (batch !== undefined) student.batch = String(batch).trim() || "ADS 251";
    if (department !== undefined) student.department = String(department).trim();
    if (university !== undefined) student.university = String(university).trim();
    if (headline !== undefined) student.headline = String(headline).trim();
    if (roleBadge !== undefined) student.roleBadge = String(roleBadge).trim();
    if (shortBio !== undefined) student.shortBio = String(shortBio).trim();
    if (about !== undefined) student.about = String(about).trim();
    if (email !== undefined) student.email = String(email).trim();
    if (phone !== undefined) student.phone = String(phone).trim();
    if (location !== undefined) student.location = String(location).trim();
    if (bloodGroup !== undefined) student.bloodGroup = String(bloodGroup).trim();

    const parsedSkills = parseStringList(skills);
    if (parsedSkills !== undefined) student.skills = parsedSkills;

    const parsedInterests = parseStringList(interests);
    if (parsedInterests !== undefined) student.interests = parsedInterests;

    if (socialLinks !== undefined) student.socialLinks = normalizeSocialLinks(socialLinks);
    if (customLinks !== undefined) student.customLinks = normalizeCustomLinks(customLinks);
    if (projects !== undefined) student.projects = normalizeProjects(projects);
    if (achievements !== undefined) student.achievements = normalizeAchievements(achievements);

    if (accentTheme !== undefined && ALLOWED_THEMES.has(accentTheme)) {
      student.accentTheme = accentTheme;
    }

    if (!student.userId) {
      student.userId = req.user._id;
    }

    // If it was rejected, reset to pending when edited by student
    if (!isSuperAdmin && student.approvalStatus === "rejected") {
      student.approvalStatus = "pending";
    }

    await student.save();

    res.status(200).json({
      success: true,
      message:
        student.approvalStatus === "approved"
          ? "Your portfolio was updated successfully!"
          : "Portfolio saved! It will appear on the About page once accepted by Super Admin.",
      data: student,
    });
  } catch (error) {
    const status = error.statusCode || (error.code === 11000 ? 400 : 500);
    res.status(status).json({ success: false, message: error.message });
  } finally {
    cleanupTempFiles(req.files);
  }
};

// @desc    Accept / Approve or Reject student portfolio for the About page (Super Admin only)
// @route   PUT /api/students/:id/approval
export const updateStudentApprovalStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!["approved", "rejected", "pending"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid approval status" });
    }

    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    student.approvalStatus = status;
    if (status === "approved") {
      student.approvedAt = new Date();
      student.approvedBy = req.user._id;
      student.isPublished = true;
    } else if (status === "rejected") {
      student.approvedAt = null;
    }

    await student.save();

    res.status(200).json({
      success: true,
      message:
        status === "approved"
          ? `Student ${student.name} is now approved and added to the About page!`
          : `Student ${student.name} status updated to ${status}.`,
      data: student,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all students (including drafts) for Super Admin management
// @route   GET /api/students/admin/all
export const getAllStudentsAdmin = async (req, res) => {
  try {
    const { search } = req.query;
    const query = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim(), "i");
      query.$or = [
        { name: regex },
        { studentId: regex },
        { slug: regex },
        { headline: regex },
        { skills: regex },
      ];
    }

    const students = await Student.find(query)
      .sort({ displayOrder: 1, createdAt: 1 })
      .lean();

    res.status(200).json({
      success: true,
      count: students.length,
      data: students,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get a single student portfolio by slug (e.g. mohseen-molla)
// @route   GET /api/students/slug/:slug
export const getStudentBySlug = async (req, res) => {
  try {
    const normalizedSlug = slugify(req.params.slug || "");
    if (!normalizedSlug) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const student = await Student.findOne({ slug: normalizedSlug }).lean();
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const isSuperAdmin = req.user?.role === "superadmin";
    const isOwner =
      req.user &&
      req.user.studentId &&
      student.studentId &&
      req.user.studentId.trim().toLowerCase() === student.studentId.trim().toLowerCase();

    // If student is unpublished or draft, allow superadmin and matching owner to preview
    if (!student.isPublished && !isSuperAdmin && !isOwner) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    if (!student.email || !student.email.includes("@")) {
      student.email = `${student.studentId}@student.green.ac.bd`;
    }

    res.status(200).json({
      success: true,
      data: student,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create a new Batch ADS 251 student portfolio (Super Admin only)
// @route   POST /api/students
export const createStudent = async (req, res) => {
  try {
    const {
      name,
      studentId,
      slug: requestedSlug,
      batch,
      department,
      university,
      headline,
      roleBadge,
      shortBio,
      about,
      photoUrl: bodyPhotoUrl,
      coverUrl: bodyCoverUrl,
      email,
      phone,
      location,
      bloodGroup,
      skills,
      interests,
      socialLinks,
      customLinks,
      projects,
      achievements,
      accentTheme,
      isFeatured,
      isPublished,
      displayOrder,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: "Student name is required" });
    }
    if (!studentId || !String(studentId).trim()) {
      return res.status(400).json({ success: false, message: "Student ID is required" });
    }

    const trimmedStudentId = String(studentId).trim();
    const existingId = await Student.exists({ studentId: trimmedStudentId });
    if (existingId) {
      return res.status(400).json({
        success: false,
        message: `A student profile with ID "${trimmedStudentId}" already exists.`,
      });
    }

    const resolvedSlug = await resolveUniqueSlug({
      name: String(name).trim(),
      customSlug: requestedSlug,
      studentId: trimmedStudentId,
    });

    let photoUrl = typeof bodyPhotoUrl === "string" ? bodyPhotoUrl.trim() : "";
    let photoPublicId = "";
    let coverUrl = typeof bodyCoverUrl === "string" ? bodyCoverUrl.trim() : "";
    let coverPublicId = "";

    const photoFile = req.files?.photo?.[0];
    if (photoFile) {
      const uploadedPhoto = await uploadImageToCloudinary(photoFile, `student_${resolvedSlug}`);
      photoUrl = uploadedPhoto.url;
      photoPublicId = uploadedPhoto.publicId;
    }

    const coverFile = req.files?.cover?.[0];
    if (coverFile) {
      const uploadedCover = await uploadImageToCloudinary(coverFile, `cover_${resolvedSlug}`);
      coverUrl = uploadedCover.url;
      coverPublicId = uploadedCover.publicId;
    }

    const student = await Student.create({
      name: String(name).trim(),
      slug: resolvedSlug,
      studentId: trimmedStudentId,
      batch: batch ? String(batch).trim() : "ADS 251",
      department: department
        ? String(department).trim()
        : "Department of Artificial Intelligence & Data Science",
      university: university ? String(university).trim() : "Green University of Bangladesh",
      headline: headline ? String(headline).trim() : "",
      roleBadge: roleBadge ? String(roleBadge).trim() : "ADS 251 Scholar",
      shortBio: shortBio ? String(shortBio).trim() : "",
      about: about ? String(about).trim() : "",
      photoUrl,
      photoPublicId,
      coverUrl,
      coverPublicId,
      email: email && String(email).trim()
        ? String(email).trim()
        : `${trimmedStudentId}@student.green.ac.bd`,
      phone: phone ? String(phone).trim() : "",
      location: location !== undefined ? String(location).trim() : "",
      bloodGroup: bloodGroup ? String(bloodGroup).trim() : "",
      skills: parseStringList(skills) || [],
      interests: parseStringList(interests) || [],
      socialLinks: normalizeSocialLinks(socialLinks),
      customLinks: normalizeCustomLinks(customLinks),
      projects: normalizeProjects(projects),
      achievements: normalizeAchievements(achievements),
      accentTheme: "emerald",
      isFeatured: parseBoolean(isFeatured, false),
      isPublished: parseBoolean(isPublished, true),
      displayOrder: Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : 0,
    });

    res.status(201).json({
      success: true,
      message: `Student portfolio created at /${student.slug}`,
      data: student,
    });
  } catch (error) {
    const status = error.statusCode || (error.code === 11000 ? 400 : 500);
    res.status(status).json({ success: false, message: error.message });
  } finally {
    cleanupTempFiles(req.files);
  }
};

// @desc    Update/Fix student details, slug, social links, projects, or change/remove images (Super Admin OR matching Student ID)
// @route   PUT /api/students/:id
export const updateStudent = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const isSuperAdmin = req.user && req.user.role === "superadmin";
    const isOwner =
      req.user &&
      req.user.studentId &&
      student.studentId &&
      req.user.studentId.trim().toLowerCase() === student.studentId.trim().toLowerCase();

    if (!isSuperAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only edit your own portfolio matching your Student ID.",
      });
    }

    const {
      name,
      studentId,
      slug: requestedSlug,
      batch,
      department,
      university,
      headline,
      roleBadge,
      shortBio,
      about,
      photoUrl: bodyPhotoUrl,
      coverUrl: bodyCoverUrl,
      removePhoto,
      removeCover,
      email,
      phone,
      location,
      bloodGroup,
      skills,
      interests,
      socialLinks,
      customLinks,
      projects,
      achievements,
      accentTheme,
      isFeatured,
      isPublished,
      displayOrder,
    } = req.body;

    // Only Super Admin can change a student's official university Student ID
    if (isSuperAdmin && studentId !== undefined) {
      const trimmedId = String(studentId).trim();
      if (!trimmedId) {
        return res.status(400).json({ success: false, message: "Student ID cannot be empty" });
      }
      const duplicateId = await Student.exists({
        studentId: trimmedId,
        _id: { $ne: student._id },
      });
      if (duplicateId) {
        return res.status(400).json({
          success: false,
          message: `Student ID "${trimmedId}" is already assigned to another student.`,
        });
      }
      student.studentId = trimmedId;
    }

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (!trimmedName) {
        return res.status(400).json({ success: false, message: "Student name cannot be empty" });
      }
      student.name = trimmedName;
    }

    if (requestedSlug !== undefined && String(requestedSlug).trim() !== "") {
      student.slug = await resolveUniqueSlug({
        name: student.name,
        customSlug: requestedSlug,
        studentId: student.studentId,
        excludeId: student._id,
      });
    }

    // Handle Profile Photo: upload new, remove existing, or update external URL
    const photoFile = req.files?.photo?.[0];
    if (photoFile) {
      const uploadedPhoto = await uploadImageToCloudinary(photoFile, `student_${student.slug}`);
      await destroyCloudinaryAsset(student.photoPublicId);
      student.photoUrl = uploadedPhoto.url;
      student.photoPublicId = uploadedPhoto.publicId;
    } else if (parseBoolean(removePhoto, false)) {
      await destroyCloudinaryAsset(student.photoPublicId);
      student.photoUrl = "";
      student.photoPublicId = "";
    } else if (bodyPhotoUrl !== undefined) {
      const nextUrl = String(bodyPhotoUrl).trim();
      if (nextUrl !== student.photoUrl) {
        if (!nextUrl) {
          await destroyCloudinaryAsset(student.photoPublicId);
          student.photoPublicId = "";
        }
        student.photoUrl = nextUrl;
      }
    }

    // Handle Cover Photo: upload new, remove existing, or update external URL
    const coverFile = req.files?.cover?.[0];
    if (coverFile) {
      const uploadedCover = await uploadImageToCloudinary(coverFile, `cover_${student.slug}`);
      await destroyCloudinaryAsset(student.coverPublicId);
      student.coverUrl = uploadedCover.url;
      student.coverPublicId = uploadedCover.publicId;
    } else if (parseBoolean(removeCover, false)) {
      await destroyCloudinaryAsset(student.coverPublicId);
      student.coverUrl = "";
      student.coverPublicId = "";
    } else if (bodyCoverUrl !== undefined) {
      const nextCover = String(bodyCoverUrl).trim();
      if (nextCover !== student.coverUrl) {
        if (!nextCover) {
          await destroyCloudinaryAsset(student.coverPublicId);
          student.coverPublicId = "";
        }
        student.coverUrl = nextCover;
      }
    }

    if (batch !== undefined) student.batch = String(batch).trim() || "ADS 251";
    if (department !== undefined) student.department = String(department).trim();
    if (university !== undefined) student.university = String(university).trim();
    if (headline !== undefined) student.headline = String(headline).trim();
    if (roleBadge !== undefined) student.roleBadge = String(roleBadge).trim();
    if (shortBio !== undefined) student.shortBio = String(shortBio).trim();
    if (about !== undefined) student.about = String(about).trim();
    if (email !== undefined) student.email = String(email).trim();
    if (phone !== undefined) student.phone = String(phone).trim();
    if (location !== undefined) student.location = String(location).trim();
    if (bloodGroup !== undefined) student.bloodGroup = String(bloodGroup).trim();

    const parsedSkills = parseStringList(skills);
    if (parsedSkills !== undefined) student.skills = parsedSkills;

    const parsedInterests = parseStringList(interests);
    if (parsedInterests !== undefined) student.interests = parsedInterests;

    if (socialLinks !== undefined) student.socialLinks = normalizeSocialLinks(socialLinks);
    if (customLinks !== undefined) student.customLinks = normalizeCustomLinks(customLinks);
    if (projects !== undefined) student.projects = normalizeProjects(projects);
    if (achievements !== undefined) student.achievements = normalizeAchievements(achievements);

    if (accentTheme !== undefined && ALLOWED_THEMES.has(accentTheme)) {
      student.accentTheme = accentTheme;
    }

    if (isSuperAdmin) {
      if (isFeatured !== undefined) student.isFeatured = parseBoolean(isFeatured, student.isFeatured);
      if (isPublished !== undefined) student.isPublished = parseBoolean(isPublished, student.isPublished);
      if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) {
        student.displayOrder = Number(displayOrder);
      }
    }

    if (!student.userId && req.user) {
      student.userId = req.user._id;
    }

    await student.save();

    res.status(200).json({
      success: true,
      message: "Student portfolio updated successfully",
      data: student,
    });
  } catch (error) {
    const status = error.statusCode || (error.code === 11000 ? 400 : 500);
    res.status(status).json({ success: false, message: error.message });
  } finally {
    cleanupTempFiles(req.files);
  }
};

// @desc    Delete only the student's profile photo (Super Admin OR matching Student ID)
// @route   DELETE /api/students/:id/photo
export const deleteStudentPhoto = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const isSuperAdmin = req.user && req.user.role === "superadmin";
    const isOwner =
      req.user &&
      req.user.studentId &&
      student.studentId &&
      req.user.studentId.trim().toLowerCase() === student.studentId.trim().toLowerCase();

    if (!isSuperAdmin && !isOwner) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    await destroyCloudinaryAsset(student.photoPublicId);
    student.photoUrl = "";
    student.photoPublicId = "";
    await student.save();

    res.status(200).json({
      success: true,
      message: "Profile photo removed successfully",
      data: student,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete only the student's cover banner photo (Super Admin OR matching Student ID)
// @route   DELETE /api/students/:id/cover
export const deleteStudentCover = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const isSuperAdmin = req.user && req.user.role === "superadmin";
    const isOwner =
      req.user &&
      req.user.studentId &&
      student.studentId &&
      req.user.studentId.trim().toLowerCase() === student.studentId.trim().toLowerCase();

    if (!isSuperAdmin && !isOwner) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    await destroyCloudinaryAsset(student.coverPublicId);
    student.coverUrl = "";
    student.coverPublicId = "";
    await student.save();

    res.status(200).json({
      success: true,
      message: "Cover image removed successfully",
      data: student,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a student portfolio completely (Super Admin only)
// @route   DELETE /api/students/:id
export const deleteStudent = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    await Promise.all([
      destroyCloudinaryAsset(student.photoPublicId),
      destroyCloudinaryAsset(student.coverPublicId),
    ]);

    await student.deleteOne();

    res.status(200).json({
      success: true,
      message: `Student "${student.name}" deleted successfully`,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update a single student's directory serial order (Super Admin only)
// @route   PUT /api/students/:id/serial
export const updateStudentSerial = async (req, res) => {
  try {
    const { displayOrder } = req.body;
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: "Student portfolio not found" });
    }

    const orderNum = Number(displayOrder);
    student.displayOrder = Number.isFinite(orderNum) ? orderNum : 0;
    await student.save();

    res.status(200).json({
      success: true,
      message: `Serial updated for ${student.name} to #${student.displayOrder}`,
      data: student,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Bulk update directory serials (Super Admin only)
// @route   PUT /api/students/admin/reorder
export const bulkUpdateSerials = async (req, res) => {
  try {
    const { serials } = req.body;
    if (!Array.isArray(serials) || serials.length === 0) {
      return res.status(400).json({ success: false, message: "serials array is required" });
    }

    const bulkOps = serials.map((item) => ({
      updateOne: {
        filter: { _id: item.id },
        update: { $set: { displayOrder: Number(item.displayOrder) || 0 } },
      },
    }));

    await Student.bulkWrite(bulkOps);

    res.status(200).json({
      success: true,
      message: "Student directory serials updated successfully",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const escapeXml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

// @desc    Generate dynamic SEO XML sitemap including all approved & published student portfolios
// @route   GET /api/students/sitemap.xml (and /sitemap.xml)
export const getStudentsSitemapXml = async (req, res) => {
  try {
    const siteUrl = (process.env.FRONTEND_URL || "https://ads251.netlify.app").replace(/\/+$/, "");
    const today = new Date().toISOString().split("T")[0];

    const staticUrls = [
      { loc: "/", lastmod: today, changefreq: "daily", priority: "1.0" },
      { loc: "/About", lastmod: today, changefreq: "daily", priority: "0.95" },
      { loc: "/gub-cgpa-calculator", lastmod: today, changefreq: "weekly", priority: "0.95" },
      { loc: "/ai-chat", lastmod: today, changefreq: "daily", priority: "0.90" },
      { loc: "/class", lastmod: today, changefreq: "weekly", priority: "0.90" },
      { loc: "/exam", lastmod: today, changefreq: "weekly", priority: "0.85" },
      { loc: "/labwep", lastmod: today, changefreq: "monthly", priority: "0.85" },
      { loc: "/student-portal", lastmod: today, changefreq: "monthly", priority: "0.75" },
      { loc: "/fourtclass", lastmod: today, changefreq: "weekly", priority: "0.70" },
      { loc: "/login", lastmod: today, changefreq: "monthly", priority: "0.60" },
      { loc: "/signup", lastmod: today, changefreq: "monthly", priority: "0.60" },
    ];

    const students = await Student.find({
      isPublished: true,
      approvalStatus: { $in: ["approved", null] },
    })
      .sort({ displayOrder: 1, createdAt: 1 })
      .select("name slug studentId batch photoUrl updatedAt")
      .lean();

    const staticXml = staticUrls
      .map(
        (u) => `  <url>
    <loc>${escapeXml(`${siteUrl}${u.loc}`)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
      )
      .join("\n");

    const studentXml = students
      .map((s) => {
        const lastmod = s.updatedAt
          ? new Date(s.updatedAt).toISOString().split("T")[0]
          : today;
        const imageBlock = s.photoUrl
          ? `
    <image:image>
      <image:loc>${escapeXml(s.photoUrl)}</image:loc>
      <image:title>${escapeXml(`${s.name} - Student Portfolio (${s.studentId})`)}</image:title>
      <image:caption>${escapeXml(`${s.name}, B.Sc. in Artificial Intelligence and Data Science (${s.batch || "ADS 251"}), Green University of Bangladesh`)}</image:caption>
    </image:image>`
          : "";

        return `  <url>
    <loc>${escapeXml(`${siteUrl}/${s.slug}`)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.90</priority>${imageBlock}
  </url>`;
      })
      .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${staticXml}
${studentXml}
</urlset>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(200).send(xml);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
