import mongoose from "mongoose";

const projectSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    tag: { type: String, default: "Project", trim: true },
    description: { type: String, default: "", trim: true },
    techStack: [{ type: String, trim: true }],
    liveUrl: { type: String, default: "", trim: true },
    repoUrl: { type: String, default: "", trim: true },
  },
  { _id: true }
);

const achievementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: "", trim: true },
    year: { type: String, default: "", trim: true },
  },
  { _id: true }
);

const customLinkSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
  },
  { _id: true }
);

const studentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Student name is required"],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, "Profile slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    studentId: {
      type: String,
      required: [true, "Student ID is required"],
      unique: true,
      trim: true,
    },
    batch: {
      type: String,
      default: "ADS 251",
      trim: true,
    },
    department: {
      type: String,
      default: "Department of Artificial Intelligence & Data Science",
      trim: true,
    },
    university: {
      type: String,
      default: "Green University of Bangladesh",
      trim: true,
    },
    headline: {
      type: String,
      default: "",
      trim: true,
    },
    roleBadge: {
      type: String,
      default: "ADS 251 Scholar",
      trim: true,
    },
    shortBio: {
      type: String,
      default: "",
      trim: true,
    },
    about: {
      type: String,
      default: "",
      trim: true,
    },
    photoUrl: {
      type: String,
      default: "",
      trim: true,
    },
    photoPublicId: {
      type: String,
      default: "",
    },
    coverUrl: {
      type: String,
      default: "",
      trim: true,
    },
    coverPublicId: {
      type: String,
      default: "",
    },
    email: {
      type: String,
      default: "",
      trim: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    location: {
      type: String,
      default: "Dhaka, Bangladesh",
      trim: true,
    },
    bloodGroup: {
      type: String,
      default: "",
      trim: true,
    },
    skills: [{ type: String, trim: true }],
    interests: [{ type: String, trim: true }],
    socialLinks: {
      github: { type: String, default: "", trim: true },
      linkedin: { type: String, default: "", trim: true },
      facebook: { type: String, default: "", trim: true },
      instagram: { type: String, default: "", trim: true },
      twitter: { type: String, default: "", trim: true },
      youtube: { type: String, default: "", trim: true },
      kaggle: { type: String, default: "", trim: true },
      portfolio: { type: String, default: "", trim: true },
      whatsapp: { type: String, default: "", trim: true },
      telegram: { type: String, default: "", trim: true },
    },
    customLinks: [customLinkSchema],
    projects: [projectSchema],
    achievements: [achievementSchema],
    accentTheme: {
      type: String,
      enum: ["indigo", "cyan", "emerald", "violet", "amber", "rose"],
      default: "indigo",
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "approved",
      index: true,
    },
    approvedAt: {
      type: Date,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Student", studentSchema);
