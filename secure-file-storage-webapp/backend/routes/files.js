import express from "express";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";
import { DynamoService } from "../db.js";
import { authenticateToken } from "./auth.js";

const router = express.Router();

// Initialize S3 client
const s3Client = new S3Client({
  region: process.env.AWS_REGION || "us-east-1"
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME || "your-secure-storage-bucket";

// Apply authentication to all file routes
router.use(authenticateToken);

// Get presigned URL for file upload
router.post("/presign", async (req, res) => {
  try {
    const { filename, contentType } = req.body;
    const userId = req.user.username;

    if (!filename) {
      return res.status(400).json({ error: "Filename is required" });
    }

    // Generate unique file ID and S3 key
    const fileId = uuidv4();
    const s3Key = `${userId}/${fileId}`;

    // Create presigned URL for upload
    const command = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: s3Key,
      ContentType: contentType || "application/octet-stream",
      Metadata: {
        "user-id": userId,
        "file-id": fileId,
        "original-name": filename
      }
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { 
      expiresIn: 900 // 15 minutes
    });

    res.json({
      uploadUrl,
      fileId,
      s3Key
    });

  } catch (error) {
    console.error("Presign error:", error);
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

// Save file metadata after successful upload
router.post("/", async (req, res) => {
  try {
    const { fileId, s3Key, filename, iv, encryptedKey, contentType, fileSize } = req.body;
    const userId = req.user.username;

    if (!fileId || !s3Key || !filename || !iv || !encryptedKey) {
      return res.status(400).json({ error: "Missing required file metadata" });
    }

    const fileData = {
      fileId,
      userId,
      s3Key,
      filename,
      contentType: contentType || "application/octet-stream",
      fileSize: fileSize || 0,
      iv,
      encryptedKey,
      isPublic: false,
      sharedWith: []
    };

    await DynamoService.createFileRecord(fileData);

    res.status(201).json({
      message: "File metadata saved successfully",
      fileId
    });

  } catch (error) {
    console.error("Save file metadata error:", error);
    res.status(500).json({ error: "Failed to save file metadata" });
  }
});

// Get user's files
router.get("/", async (req, res) => {
  try {
    const userId = req.user.username;
    const files = await DynamoService.getFilesByUser(userId);

    // Remove sensitive data from response
    const safeFiles = files.map(file => ({
      fileId: file.fileId,
      filename: file.filename,
      contentType: file.contentType,
      fileSize: file.fileSize,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      isPublic: file.isPublic,
      sharedWith: file.sharedWith?.length || 0
    }));

    res.json(safeFiles);

  } catch (error) {
    console.error("Get files error:", error);
    res.status(500).json({ error: "Failed to retrieve files" });
  }
});

// Get specific file metadata and download URL
router.get("/:fileId", async (req, res) => {
  try {
    const { fileId } = req.params;
    const userId = req.user.username;

    const file = await DynamoService.getFileById(fileId);
    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check access permissions
    const hasAccess = file.userId === userId || 
                     file.isPublic || 
                     (file.sharedWith && file.sharedWith.includes(userId));

    if (!hasAccess) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Generate presigned URL for download
    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: file.s3Key
    });

    const downloadUrl = await getSignedUrl(s3Client, command, { 
      expiresIn: 900 // 15 minutes
    });

    res.json({
      fileId: file.fileId,
      filename: file.filename,
      contentType: file.contentType,
      fileSize: file.fileSize,
      iv: file.iv,
      encryptedKey: file.encryptedKey,
      downloadUrl,
      createdAt: file.createdAt,
      isOwner: file.userId === userId
    });

  } catch (error) {
    console.error("Get file error:", error);
    res.status(500).json({ error: "Failed to get file" });
  }
});

// Share file with other users
router.post("/:fileId/share", async (req, res) => {
  try {
    const { fileId } = req.params;
    const { sharedWith, isPublic } = req.body;
    const userId = req.user.username;

    const file = await DynamoService.getFileById(fileId);
    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file
    if (file.userId !== userId) {
      return res.status(403).json({ error: "Only file owner can share files" });
    }

    const shareSettings = {
      sharedWith: Array.isArray(sharedWith) ? sharedWith : [],
      isPublic: Boolean(isPublic)
    };

    await DynamoService.updateFileSharing(fileId, shareSettings);

    res.json({
      message: "File sharing updated successfully",
      fileId,
      ...shareSettings
    });

  } catch (error) {
    console.error("Share file error:", error);
    res.status(500).json({ error: "Failed to update file sharing" });
  }
});

// Delete file
router.delete("/:fileId", async (req, res) => {
  try {
    const { fileId } = req.params;
    const userId = req.user.username;

    const file = await DynamoService.getFileById(fileId);
    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file
    if (file.userId !== userId) {
      return res.status(403).json({ error: "Only file owner can delete files" });
    }

    // Delete from S3
    const deleteCommand = new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: file.s3Key
    });
    await s3Client.send(deleteCommand);

    // Delete from DynamoDB
    await DynamoService.deleteFile(fileId, userId);

    res.json({
      message: "File deleted successfully",
      fileId
    });

  } catch (error) {
    console.error("Delete file error:", error);
    res.status(500).json({ error: "Failed to delete file" });
  }
});

// Get shared files (files shared with current user)
router.get("/shared/list", async (req, res) => {
  try {
    const userId = req.user.username;
    const sharedFiles = await DynamoService.getSharedFiles(userId);

    // Filter out user's own files and remove sensitive data
    const safeFiles = sharedFiles
      .filter(file => file.userId !== userId)
      .map(file => ({
        fileId: file.fileId,
        filename: file.filename,
        contentType: file.contentType,
        fileSize: file.fileSize,
        createdAt: file.createdAt,
        sharedBy: file.userId,
        isPublic: file.isPublic
      }));

    res.json(safeFiles);

  } catch (error) {
    console.error("Get shared files error:", error);
    res.status(500).json({ error: "Failed to retrieve shared files" });
  }
});

export default router;