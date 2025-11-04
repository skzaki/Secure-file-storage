# 🔐 Secure File Storage Web Application

A full-stack, end-to-end encrypted file storage web app using vanilla HTML/CSS/JS for the frontend and Node.js/Express/AWS for the backend. All encryption is done in the browser for maximum privacy.

---

## 🚀 Features

- **User Signup/Login** with password-based key encryption
- **Client-side encryption**: RSA-OAEP (2048) + AES-GCM (256)
- **File upload/download** with hybrid encryption
- **File sharing** (public or with specific users)
- **AWS S3** for file storage (encrypted blobs)
- **AWS DynamoDB** for metadata and user management
- **JWT authentication**
- **Modern, responsive UI**

---

## 🏗️ Project Structure

```
secure-file-storage-webapp/
├── backend/
│   ├── server.js          # Express server
│   ├── db.js              # DynamoDB service
│   └── routes/
│       ├── auth.js        # Auth endpoints
│       └── files.js       # File endpoints
├── frontend/
│   ├── index.html         # Login/signup page
│   ├── dashboard.html     # File dashboard
│   ├── style.css          # Styles
│   └── app.js             # Frontend logic
├── .env.example           # Environment config template
├── package.json           # Dependencies
└── README.md              # This file
```

---

## 🪪 Step-by-Step: Connect AWS Credentials & Use This Project

1. **Create an AWS Account**
   - Go to [AWS Console](https://aws.amazon.com/console/) and sign up/log in.

2. **Create an IAM User**
   - Go to IAM > Users > Add user
   - Username: `secure-storage-user` (or any name)
   - Select **Programmatic access**
   - Click Next

3. **Attach Permissions**
   - Click "Attach existing policies directly"
   - Click "Create policy" and use the policy in the "AWS IAM Policy Example" section below (replace `YOUR_BUCKET_NAME`)
   - Attach this custom policy to your user

4. **Download Credentials**
   - After user creation, download the `.csv` file with `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`

5. **Create S3 Bucket**
   - Go to S3 > Create bucket
   - Name: e.g. `secure-storage-bucket-123`
   - Region: `ap-south-1` (or your choice, but match in `.env`)
   - Enable CORS for your frontend origin (see below)

6. **Create DynamoDB Tables**
   - Go to DynamoDB > Create table
   - Table 1: `SecureStorage-Users` (Partition key: `userId` [String])
   - Table 2: `SecureStorage-Files` (Partition key: `fileId` [String])
   - Add GSI to Files: `UserIndex` (Partition key: `userId` [String])

7. **Configure .env**
   - Copy `.env.example` to `.env`
   - Fill in your AWS credentials, region, bucket, table names, and a strong JWT secret

8. **Run the Project**
   - `npm install`
   - `node backend/server.js`
   - Open [http://localhost:4000](http://localhost:4000)

**CORS for S3 Example:**
```
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "POST", "DELETE"],
    "AllowedOrigins": ["http://localhost:4000"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

---

## 🧠 How the Project Works: Logic & Encryption Explained

### 1. **User Registration & Key Management**
- On signup, the browser generates an RSA keypair (2048 bits) using the Web Crypto API.
- The **private key** is encrypted with the user's password (PBKDF2 + AES-GCM) and sent to the backend for storage in DynamoDB.
- The **public key** is stored as-is in DynamoDB.
- The server never sees the user's raw private key or password.

### 2. **Login**
- The encrypted private key is fetched from DynamoDB.
- The user enters their password, which is used to decrypt the private key in the browser.
- If decryption fails, login fails (password is never sent to the server).

### 3. **File Upload (Hybrid Encryption)**
- The browser generates a random AES-GCM key (256 bits) and IV for each file.
- The file is encrypted with AES-GCM in the browser.
- The AES key is encrypted with the user's public RSA key (RSA-OAEP).
- The encrypted file is uploaded to S3.
- The encrypted AES key, IV, and file metadata are stored in DynamoDB.

### 4. **File Download**
- The encrypted file is fetched from S3.
- The encrypted AES key and IV are fetched from DynamoDB.
- The AES key is decrypted with the user's private RSA key in the browser.
- The file is decrypted with AES-GCM in the browser.

### 5. **File Sharing**
- To share a file, the owner fetches the recipient's public key from DynamoDB.
- The file's AES key is encrypted with the recipient's public key and stored as a "shared key" in DynamoDB.
- The recipient can then decrypt the AES key with their private key and access the file.
- Public sharing: a special "public" key is used, or the file is marked as public in metadata.

### 6. **Authentication**
- JWT tokens are issued on login and stored in localStorage.
- All API requests include the JWT for authentication.

---

## 🛠️ Service & Module Workflow (Detailed)

### **Frontend (Vanilla JS)**
- `index.html` / `dashboard.html`: UI for login, signup, file management
- `app.js`: Handles all cryptography, API calls, and UI updates
  - Generates keys, encrypts/decrypts files, manages JWT
  - Calls backend endpoints for signup, login, upload, download, share

### **Backend (Node.js/Express)**
- `server.js`: Main server, loads environment, serves frontend, sets up routes
- `db.js`: Connects to DynamoDB, provides helper functions for user and file operations
- `routes/auth.js`: Handles `/api/auth/signup` and `/api/auth/login`
  - Signup: stores encrypted private key and public key
  - Login: fetches encrypted private key and public key
- `routes/files.js`: Handles `/api/files` endpoints
  - Upload: receives encrypted file, stores in S3, saves metadata and encrypted AES key in DynamoDB
  - Download: fetches encrypted file from S3, AES key from DynamoDB
  - Share: updates DynamoDB with shared keys for recipients

### **AWS Services**
- **S3**: Stores encrypted file blobs
- **DynamoDB**: Stores user info, file metadata, encrypted keys, sharing info
- **IAM**: Controls access to S3 and DynamoDB

### **Workflow Example**
1. User signs up → browser generates keys → sends encrypted private key & public key to backend → stored in DynamoDB
2. User logs in → fetches encrypted private key → decrypts in browser
3. User uploads file → browser encrypts file & AES key → uploads to S3 & DynamoDB
4. User shares file → browser encrypts AES key for recipient → backend updates DynamoDB
5. User downloads file → fetches encrypted file & key → decrypts in browser

---

## ⚙️ Setup & Deployment

### 1. **Clone & Install**
```sh
npm install
```

### 2. **Configure AWS**
- Copy `.env.example` to `.env` and fill in:
  - `AWS_REGION=ap-south-1` (or your region)
  - `AWS_ACCESS_KEY_ID=...`
  - `AWS_SECRET_ACCESS_KEY=...`
  - `S3_BUCKET_NAME=...` (must exist)
  - `USERS_TABLE=SecureStorage-Users`
  - `FILES_TABLE=SecureStorage-Files`
  - `JWT_SECRET=...` (make this strong)

### 3. **Create AWS Resources**
- **S3 Bucket**: Create in your region, set CORS for localhost
- **DynamoDB Tables**:
  - `SecureStorage-Users` (partition key: `userId` [String])
  - `SecureStorage-Files` (partition key: `fileId` [String])
    - Add GSI: `UserIndex` (partition key: `userId` [String])
- **IAM User/Policy**: Allow S3 and DynamoDB access (see below)

### 4. **Run the Server**
```sh
node backend/server.js
```
- Visit [http://localhost:4000](http://localhost:4000)

---

## 🔒 Security Model

- **Signup**: Browser generates RSA keypair. Private key is encrypted with password (PBKDF2 + AES-GCM) and sent to server. Public key is stored as-is.
- **Login**: Encrypted private key is fetched and decrypted in browser using password.
- **Upload**: File is encrypted with random AES key. AES key is encrypted with user's public key. Encrypted file is uploaded to S3, encrypted AES key and IV are stored in DynamoDB.
- **Download**: Encrypted file is fetched from S3. AES key is decrypted with user's private key. File is decrypted in browser.
- **Sharing**: Owner can share file with other users (by username) or make it public. Shared users get access to the encrypted AES key.

---

## 🖥️ Frontend Usage

- **index.html**: Signup or login. All crypto is done in-browser.
- **dashboard.html**: Upload, download, share, and delete files. See your files and files shared with you.
- **app.js**: Handles all crypto, API calls, and UI logic.

---

## 🧪 Testing

- Signup with a new username
- Login and upload a file
- Download and verify file integrity
- Share a file with another user (signup as a second user)
- Try public sharing

---

## 📝 Notes & Tips

- **All encryption is client-side**: Server never sees your decrypted files or private keys.
- **Use HTTPS in production** for security.
- **JWT secret** should be strong and private.
- **CORS**: Make sure your S3 bucket allows requests from your frontend origin.
- **AWS costs**: DynamoDB and S3 have free tiers, but monitor usage.

---

## 📚 References
- [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API)
- [AWS S3 Docs](https://docs.aws.amazon.com/s3/)
- [AWS DynamoDB Docs](https://docs.aws.amazon.com/dynamodb/)
- [Express.js](https://expressjs.com/)

---

## 🛠️ Customization
- Add file/folder organization
- Add file previews
- Add email notifications
- Add audit logging
- Deploy frontend to S3/CloudFront, backend to EC2/Lambda

---

## 🏁 License
MIT