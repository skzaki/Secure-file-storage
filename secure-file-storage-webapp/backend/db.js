import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand, UpdateCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Initialize DynamoDB client
console.log("DynamoDB Client Config:");
console.log("- Region:", process.env.AWS_REGION || "us-east-1");
console.log("- Access Key ID:", process.env.AWS_ACCESS_KEY_ID?.substring(0, 10) + "...");
console.log("- Users Table:", process.env.USERS_TABLE || "SecureStorage-Users");

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

const docClient = DynamoDBDocumentClient.from(client);

// Table names
const USERS_TABLE = process.env.USERS_TABLE || "SecureStorage-Users";
const FILES_TABLE = process.env.FILES_TABLE || "SecureStorage-Files";

export class DynamoService {
  // User operations
  static async createUser(userData) {
    const params = {
      TableName: USERS_TABLE,
      Item: {
        userId: userData.username, // Using username as primary key
        ...userData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      // Remove ConditionExpression for now to test basic connectivity
    };

    try {
      console.log("Attempting to create user in table:", USERS_TABLE);
      console.log("Region:", process.env.AWS_REGION || "us-east-1");
      await docClient.send(new PutCommand(params));
      console.log("✅ User created successfully in DynamoDB");
      return { success: true };
    } catch (error) {
      console.error("❌ DynamoDB createUser error:", error);
      if (error.name === "ConditionalCheckFailedException") {
        throw new Error("User already exists");
      }
      throw error;
    }
  }

  static async getUserByUsername(username) {
    const params = {
      TableName: USERS_TABLE,
      Key: { userId: username }
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      return result.Item || null;
    } catch (error) {
      console.error("Error getting user:", error);
      return null;
    }
  }

  static async updateUser(username, updates) {
    const params = {
      TableName: USERS_TABLE,
      Key: { userId: username },
      UpdateExpression: "SET updatedAt = :updatedAt",
      ExpressionAttributeValues: {
        ":updatedAt": new Date().toISOString(),
        ...updates
      }
    };

    // Build update expression dynamically
    const updateExpressions = ["updatedAt = :updatedAt"];
    Object.keys(updates).forEach(key => {
      updateExpressions.push(`${key} = :${key}`);
    });
    params.UpdateExpression = `SET ${updateExpressions.join(", ")}`;

    try {
      await docClient.send(new UpdateCommand(params));
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  // File operations
  static async createFileRecord(fileData) {
    const params = {
      TableName: FILES_TABLE,
      Item: {
        fileId: fileData.fileId,
        userId: fileData.userId,
        ...fileData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    };

    try {
      await docClient.send(new PutCommand(params));
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  static async getFilesByUser(userId) {
    const params = {
      TableName: FILES_TABLE,
      IndexName: "UserIndex", // Assuming GSI on userId
      KeyConditionExpression: "userId = :userId",
      ExpressionAttributeValues: {
        ":userId": userId
      },
      ScanIndexForward: false // Latest files first
    };

    try {
      const result = await docClient.send(new QueryCommand(params));
      return result.Items || [];
    } catch (error) {
      console.error("Error getting user files:", error);
      return [];
    }
  }

  static async getFileById(fileId) {
    const params = {
      TableName: FILES_TABLE,
      Key: { fileId }
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      return result.Item || null;
    } catch (error) {
      console.error("Error getting file:", error);
      return null;
    }
  }

  static async updateFileSharing(fileId, shareSettings) {
    const params = {
      TableName: FILES_TABLE,
      Key: { fileId },
      UpdateExpression: "SET sharedWith = :sharedWith, isPublic = :isPublic, updatedAt = :updatedAt",
      ExpressionAttributeValues: {
        ":sharedWith": shareSettings.sharedWith || [],
        ":isPublic": shareSettings.isPublic || false,
        ":updatedAt": new Date().toISOString()
      }
    };

    try {
      await docClient.send(new UpdateCommand(params));
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  static async deleteFile(fileId, userId) {
    const params = {
      TableName: FILES_TABLE,
      Key: { fileId },
      ConditionExpression: "userId = :userId", // Ensure user owns the file
      ExpressionAttributeValues: {
        ":userId": userId
      }
    };

    try {
      await docClient.send(new DeleteCommand(params));
      return { success: true };
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") {
        throw new Error("File not found or access denied");
      }
      throw error;
    }
  }

  // Share operations
  static async getSharedFiles(userId) {
    const params = {
      TableName: FILES_TABLE,
      FilterExpression: "contains(sharedWith, :userId) OR isPublic = :isPublic",
      ExpressionAttributeValues: {
        ":userId": userId,
        ":isPublic": true
      }
    };

    try {
      const result = await docClient.send(new QueryCommand(params));
      return result.Items || [];
    } catch (error) {
      console.error("Error getting shared files:", error);
      return [];
    }
  }
}

export default DynamoService;