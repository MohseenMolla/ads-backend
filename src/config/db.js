import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const connectDB = async (retries = 3, delayMs = 5000) => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
    });

    console.log("MongoDB Connected");
  } catch (error) {
    console.error("MongoDB Error:", error.message);
    if (retries > 0) {
      console.log(`Retrying MongoDB connection in ${delayMs / 1000}s... (${retries} attempts remaining)`);
      setTimeout(() => connectDB(retries - 1, delayMs), delayMs);
    } else {
      console.error(
        "\n [MongoDB Atlas Tip]: If 'Server selection timed out' persists, your current IP address may not be whitelisted.\n" +
        "Go to MongoDB Atlas -> Network Access -> Add IP Address -> Select 'Allow Access From Anywhere (0.0.0.0/0)' or 'Add Current IP Address'.\n"
      );
    }
  }
};

export default connectDB;