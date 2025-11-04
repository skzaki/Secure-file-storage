import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { DynamoService } from "../db.js";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "your-super-secret-jwt-key-change-this-in-production";

// Middleware to verify JWT token
export const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }
    req.user = user;
    next();
  });
};

// Signup endpoint
router.post("/signup", async (req, res) => {
  try {
    console.log("Signup request received:", req.body);
    const { username, password, publicKey, encryptedPrivateKey, salt, iv } = req.body;

    console.log("Extracted fields:", { 
      username: !!username, 
      password: !!password, 
      publicKey: !!publicKey, 
      encryptedPrivateKey: !!encryptedPrivateKey, 
      salt: !!salt, 
      iv: !!iv 
    });

    // Validate input
    if (!username || !password || !publicKey || !encryptedPrivateKey || !salt || !iv) {
      console.error("Validation failed - missing fields");
      return res.status(400).json({ error: "All fields are required" });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user data
    const userData = {
      username,
      password: hashedPassword,
      publicKey,
      encryptedPrivateKey,
      salt,
      iv
    };

    // Save to DynamoDB
    await DynamoService.createUser(userData);

    res.status(201).json({ 
      message: "User created successfully",
      username: username
    });

  } catch (error) {
    console.error("Signup error details:", error);
    console.error("Error name:", error.name);
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    
    if (error.message === "User already exists") {
      return res.status(409).json({ error: "Username already exists" });
    }
    res.status(500).json({ error: "Failed to create user" });
  }
});

// Login endpoint
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    // Validate input
    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required" });
    }

    // Get user from database
    const user = await DynamoService.getUserByUsername(username);
    if (!user) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    // Check password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    // Generate JWT token
    const token = jwt.sign(
      { 
        username: user.username,
        userId: user.userId 
      },
      JWT_SECRET,
      { expiresIn: "24h" }
    );

    res.json({
      message: "Login successful",
      token,
      user: {
        username: user.username,
        userId: user.userId
      }
    });

  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed" });
  }
});

// Get current user info
router.get("/me", authenticateToken, async (req, res) => {
  try {
    const user = await DynamoService.getUserByUsername(req.user.username);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Return user info without sensitive data
    const { password, ...userInfo } = user;
    res.json(userInfo);

  } catch (error) {
    console.error("Get user error:", error);
    res.status(500).json({ error: "Failed to get user info" });
  }
});

// Refresh token
router.post("/refresh", authenticateToken, (req, res) => {
  try {
    // Generate new token
    const newToken = jwt.sign(
      { 
        username: req.user.username,
        userId: req.user.userId 
      },
      JWT_SECRET,
      { expiresIn: "24h" }
    );

    res.json({ token: newToken });

  } catch (error) {
    console.error("Token refresh error:", error);
    res.status(500).json({ error: "Failed to refresh token" });
  }
});

export default router;