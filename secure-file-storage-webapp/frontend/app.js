// Configuration
const API_BASE = "http://localhost:4000/api";
let currentUser = null;
let privateKey = null;
let currentShareFileId = null;

// Utility functions for crypto operations
const CryptoUtils = {
    // Convert ArrayBuffer to Base64
    arrayBufferToBase64(buffer) {
        return btoa(String.fromCharCode(...new Uint8Array(buffer)));
    },

    // Convert Base64 to ArrayBuffer
    base64ToArrayBuffer(base64) {
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes.buffer;
    },

    // Generate RSA key pair
    async generateKeyPair() {
        return await crypto.subtle.generateKey(
            {
                name: "RSA-OAEP",
                modulusLength: 2048,
                publicExponent: new Uint8Array([1, 0, 1]),
                hash: "SHA-256"
            },
            true,
            ["encrypt", "decrypt"]
        );
    },

    // Export public key to Base64
    async exportPublicKey(publicKey) {
        const exported = await crypto.subtle.exportKey("spki", publicKey);
        return this.arrayBufferToBase64(exported);
    },

    // Export private key to ArrayBuffer
    async exportPrivateKey(privateKey) {
        return await crypto.subtle.exportKey("pkcs8", privateKey);
    },

    // Import public key from Base64
    async importPublicKey(base64Key) {
        const keyData = this.base64ToArrayBuffer(base64Key);
        return await crypto.subtle.importKey(
            "spki",
            keyData,
            { name: "RSA-OAEP", hash: "SHA-256" },
            true,
            ["encrypt"]
        );
    },

    // Import private key from ArrayBuffer
    async importPrivateKey(keyData) {
        return await crypto.subtle.importKey(
            "pkcs8",
            keyData,
            { name: "RSA-OAEP", hash: "SHA-256" },
            true,
            ["decrypt"]
        );
    },

    // Derive AES key from password
    async deriveKeyFromPassword(password, salt, iterations = 100000) {
        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(password),
            { name: "PBKDF2" },
            false,
            ["deriveKey"]
        );

        return await crypto.subtle.deriveKey(
            {
                name: "PBKDF2",
                salt: salt,
                iterations: iterations,
                hash: "SHA-256"
            },
            keyMaterial,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
        );
    },

    // Generate AES key
    async generateAESKey() {
        return await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            true,
            ["encrypt", "decrypt"]
        );
    },

    // Encrypt data with AES
    async encryptWithAES(data, key) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv: iv },
            key,
            data
        );
        return { encrypted, iv };
    },

    // Decrypt data with AES
    async decryptWithAES(encryptedData, key, iv) {
        return await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: iv },
            key,
            encryptedData
        );
    },

    // Encrypt AES key with RSA public key
    async encryptAESKey(aesKey, publicKey) {
        const keyData = await crypto.subtle.exportKey("raw", aesKey);
        return await crypto.subtle.encrypt(
            { name: "RSA-OAEP" },
            publicKey,
            keyData
        );
    },

    // Decrypt AES key with RSA private key
    async decryptAESKey(encryptedKey, privateKey) {
        const decryptedKeyData = await crypto.subtle.decrypt(
            { name: "RSA-OAEP" },
            privateKey,
            encryptedKey
        );
        return await crypto.subtle.importKey(
            "raw",
            decryptedKeyData,
            { name: "AES-GCM" },
            false,
            ["encrypt", "decrypt"]
        );
    }
};

// UI utility functions
const UI = {
    showLoading(message = "Loading...") {
        const overlay = document.getElementById('loadingOverlay');
        const text = document.getElementById('loadingText');
        if (text) text.textContent = message;
        if (overlay) overlay.classList.remove('hidden');
    },

    hideLoading() {
        const overlay = document.getElementById('loadingOverlay');
        if (overlay) overlay.classList.add('hidden');
    },

    showToast(message, type = 'success') {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        // small inline SVG icons for toast types
        const ICONS = {
            success: `<svg class="toast-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 6L9 17l-5-5" stroke="#4CAF50" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
            error: `<svg class="toast-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 6L6 18M6 6l12 12" stroke="#e74c3c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
            info: `<svg class="toast-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="9" stroke="#3498db" stroke-width="1.4"/><path d="M12 8v.01M11.8 11.5h.4v4" stroke="#3498db" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
            warning: `<svg class="toast-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94A2 2 0 0 0 22.18 18L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="#f39c12" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 9v4M12 17h.01" stroke="#f39c12" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <div class="toast-inner">
                <div class="toast-icon">${ICONS[type] || ICONS.info}</div>
                <div class="toast-message">${message}</div>
            </div>
        `;

        container.appendChild(toast);

        // auto-dismiss with subtle exit
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(8px)';
            setTimeout(() => toast.remove(), 300);
        }, 4200);
    },

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    },

    formatDate(dateString) {
        return new Date(dateString).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }
};

// API functions
const API = {
    async request(endpoint, options = {}) {
        const url = `${API_BASE}${endpoint}`;
        const token = localStorage.getItem('token');
        
        const config = {
            headers: {
                'Content-Type': 'application/json',
                ...(token && { 'Authorization': `Bearer ${token}` }),
                ...options.headers
            },
            ...options
        };

        try {
            const response = await fetch(url, config);
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Request failed');
            }

            return await response.json();
        } catch (error) {
            console.error('API Error:', error);
            throw error;
        }
    },

    async signup(userData) {
        return await this.request('/auth/signup', {
            method: 'POST',
            body: JSON.stringify(userData)
        });
    },

    async login(credentials) {
        return await this.request('/auth/login', {
            method: 'POST',
            body: JSON.stringify(credentials)
        });
    },

    async getCurrentUser() {
        return await this.request('/auth/me');
    },

    async getPresignedUrl(fileData) {
        return await this.request('/files/presign', {
            method: 'POST',
            body: JSON.stringify(fileData)
        });
    },

    async saveFileMetadata(metadata) {
        return await this.request('/files', {
            method: 'POST',
            body: JSON.stringify(metadata)
        });
    },

    async getFiles() {
        return await this.request('/files');
    },

    async getFile(fileId) {
        return await this.request(`/files/${fileId}`);
    },

    async shareFile(fileId, shareSettings) {
        return await this.request(`/files/${fileId}/share`, {
            method: 'POST',
            body: JSON.stringify(shareSettings)
        });
    },

    async deleteFile(fileId) {
        return await this.request(`/files/${fileId}`, {
            method: 'DELETE'
        });
    },

    async getSharedFiles() {
        return await this.request('/files/shared/list');
    }
};

// Authentication functions
async function handleSignup(event) {
    event.preventDefault();
    
    const username = document.getElementById('signupUsername').value;
    const password = document.getElementById('signupPassword').value;
    const confirmPassword = document.getElementById('signupPasswordConfirm').value;

    if (password !== confirmPassword) {
        UI.showToast('Passwords do not match', 'error');
        return;
    }

    try {
        UI.showLoading('Generating encryption keys...');

        // Generate RSA key pair
        const keyPair = await CryptoUtils.generateKeyPair();
        
        // Export public key
        const publicKeyBase64 = await CryptoUtils.exportPublicKey(keyPair.publicKey);
        
        // Export and encrypt private key
        const privateKeyData = await CryptoUtils.exportPrivateKey(keyPair.privateKey);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const aesKey = await CryptoUtils.deriveKeyFromPassword(password, salt);
        
        const { encrypted: encryptedPrivateKey, iv } = await CryptoUtils.encryptWithAES(
            privateKeyData, 
            aesKey
        );

        // Send to server
        await API.signup({
            username,
            password,
            publicKey: publicKeyBase64,
            encryptedPrivateKey: CryptoUtils.arrayBufferToBase64(encryptedPrivateKey),
            salt: CryptoUtils.arrayBufferToBase64(salt),
            iv: CryptoUtils.arrayBufferToBase64(iv)
        });

        UI.hideLoading();
        UI.showToast('Account created successfully! Please log in.');
        showLoginForm();

    } catch (error) {
        UI.hideLoading();
        UI.showToast(error.message, 'error');
    }
}

async function handleLogin(event) {
    event.preventDefault();
    
    const username = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;

    try {
        UI.showLoading('Logging in...');

        // Login to get token
        const loginResponse = await API.login({ username, password });
        localStorage.setItem('token', loginResponse.token);

        // Get user data to decrypt private key
        const userData = await API.getCurrentUser();
        
        // Decrypt private key
        const encryptedPrivateKey = CryptoUtils.base64ToArrayBuffer(userData.encryptedPrivateKey);
        const salt = CryptoUtils.base64ToArrayBuffer(userData.salt);
        const iv = CryptoUtils.base64ToArrayBuffer(userData.iv);

        const aesKey = await CryptoUtils.deriveKeyFromPassword(password, salt);
        const decryptedPrivateKeyData = await CryptoUtils.decryptWithAES(
            encryptedPrivateKey, 
            aesKey, 
            iv
        );

        privateKey = await CryptoUtils.importPrivateKey(decryptedPrivateKeyData);
        currentUser = userData;

        UI.hideLoading();
        window.location.href = 'dashboard.html';

    } catch (error) {
        UI.hideLoading();
        UI.showToast(error.message, 'error');
    }
}

function logout() {
    localStorage.removeItem('token');
    currentUser = null;
    privateKey = null;
    window.location.href = 'index.html';
}

// Form switching functions
function showSignupForm() {
    document.getElementById('loginForm').classList.add('hidden');
    document.getElementById('signupForm').classList.remove('hidden');
}

function showLoginForm() {
    document.getElementById('signupForm').classList.add('hidden');
    document.getElementById('loginForm').classList.remove('hidden');
}

// Dashboard functions
async function initializeDashboard() {
    try {
        UI.showLoading('Initializing...');
        
        // Get current user and decrypt private key if needed
        if (!currentUser) {
            currentUser = await API.getCurrentUser();
            
            // We'll need to get the password again for private key decryption
            // In a real app, you'd want to keep the private key in memory during the session
            // For now, we'll handle it when needed
        }

        // Update UI with user info
        const usernameEl = document.getElementById('username');
        if (usernameEl) {
            usernameEl.textContent = currentUser.username;
        }

        // Setup file upload handlers
        setupFileUpload();

            // Setup subtle dashboard parallax (if ornaments present)
            try { setupDashboardParallax(); } catch(e) { /* non-fatal */ }

        // Load user's files
        await loadFiles();

        UI.hideLoading();

    } catch (error) {
        UI.hideLoading();
        UI.showToast(error.message, 'error');
        logout();
    }
}

function setupFileUpload() {
    const fileInput = document.getElementById('fileInput');
    const uploadArea = document.getElementById('uploadArea');

    if (fileInput) {
        fileInput.addEventListener('change', handleFileUpload);
    }

    if (uploadArea) {
        // Drag and drop handlers
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.classList.add('drag-over');
        });

        uploadArea.addEventListener('dragleave', () => {
            uploadArea.classList.remove('drag-over');
        });

        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('drag-over');
            const files = Array.from(e.dataTransfer.files);
            handleMultipleFiles(files);
        });
    }
}

async function handleFileUpload(event) {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    await handleMultipleFiles(files);
}

async function handleMultipleFiles(files) {
    for (let i = 0; i < files.length; i++) {
        await uploadSingleFile(files[i], i + 1, files.length);
    }
    
    // Refresh file list
    await loadFiles();
    
    // Clear file input
    const fileInput = document.getElementById('fileInput');
    if (fileInput) fileInput.value = '';
}

async function uploadSingleFile(file, current, total) {
    try {
        const uploadProgress = document.getElementById('uploadProgress');
        const uploadArea = document.getElementById('uploadArea');
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');

        // Show progress
        if (uploadArea) uploadArea.classList.add('hidden');
        if (uploadProgress) uploadProgress.classList.remove('hidden');
        
        if (progressText) {
            progressText.textContent = `Encrypting and uploading ${file.name} (${current}/${total})...`;
        }

        // Step 1: Get presigned URL
        if (progressFill) progressFill.style.width = '10%';
        
        const presignResponse = await API.getPresignedUrl({
            filename: file.name,
            contentType: file.type
        });

        // Step 2: Encrypt file
        if (progressFill) progressFill.style.width = '30%';
        
        const aesKey = await CryptoUtils.generateAESKey();
        const fileBuffer = await file.arrayBuffer();
        const { encrypted: encryptedFile, iv } = await CryptoUtils.encryptWithAES(
            fileBuffer, 
            aesKey
        );

        // Step 3: Encrypt AES key with user's public key
        if (progressFill) progressFill.style.width = '50%';
        
        const publicKey = await CryptoUtils.importPublicKey(currentUser.publicKey);
        const encryptedAESKey = await CryptoUtils.encryptAESKey(aesKey, publicKey);

        // Step 4: Upload to S3
        if (progressFill) progressFill.style.width = '70%';
        
        await fetch(presignResponse.uploadUrl, {
            method: 'PUT',
            body: encryptedFile,
            headers: {
                'Content-Type': file.type || 'application/octet-stream'
            }
        });

        // Step 5: Save metadata
        if (progressFill) progressFill.style.width = '90%';
        
        await API.saveFileMetadata({
            fileId: presignResponse.fileId,
            s3Key: presignResponse.s3Key,
            filename: file.name,
            contentType: file.type,
            fileSize: file.size,
            iv: CryptoUtils.arrayBufferToBase64(iv),
            encryptedKey: CryptoUtils.arrayBufferToBase64(encryptedAESKey)
        });

        if (progressFill) progressFill.style.width = '100%';
        
        UI.showToast(`${file.name} uploaded successfully!`);

    } catch (error) {
        UI.showToast(`Failed to upload ${file.name}: ${error.message}`, 'error');
    } finally {
        // Reset upload UI
        setTimeout(() => {
            const uploadProgress = document.getElementById('uploadProgress');
            const uploadArea = document.getElementById('uploadArea');
            const progressFill = document.getElementById('progressFill');
            
            if (uploadProgress) uploadProgress.classList.add('hidden');
            if (uploadArea) uploadArea.classList.remove('hidden');
            if (progressFill) progressFill.style.width = '0%';
        }, 1000);
    }
}

async function loadFiles() {
    try {
        const filesLoading = document.getElementById('filesLoading');
        const filesList = document.getElementById('filesList');
        const noFiles = document.getElementById('noFiles');

        if (filesLoading) filesLoading.classList.remove('hidden');
        if (filesList) filesList.innerHTML = '';
        if (noFiles) noFiles.classList.add('hidden');

        const files = await API.getFiles();

        if (filesLoading) filesLoading.classList.add('hidden');

        if (files.length === 0) {
            if (noFiles) noFiles.classList.remove('hidden');
            return;
        }

        files.forEach(file => {
            const fileElement = createFileElement(file);
            if (filesList) filesList.appendChild(fileElement);
        });

    } catch (error) {
        UI.showToast(`Failed to load files: ${error.message}`, 'error');
        const filesLoading = document.getElementById('filesLoading');
        if (filesLoading) filesLoading.classList.add('hidden');
    }
}

function createFileElement(file, isShared = false) {
    const div = document.createElement('div');
    div.className = 'file-item';
    
    const shareInfo = isShared ? `<span>• Shared by ${file.sharedBy}</span>` : '';
    const shareCount = file.sharedWith > 0 ? `<span>• Shared with ${file.sharedWith} users</span>` : '';

    // modern SVG icons for actions
    const ICON_DOWNLOAD = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke="#9aa4b2" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 10l5 5 5-5" stroke="#cfe1ff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 15V3" stroke="#cfe1ff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const ICON_SHARE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" stroke="#9aa4b2" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3v12" stroke="#cfe1ff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 7l4-4 4 4" stroke="#6d8cff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const ICON_DELETE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 6h18" stroke="#e74c3c" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 6v14a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6" stroke="#9aa4b2" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11v6M14 11v6" stroke="#e74c3c" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    div.innerHTML = `
        <div class="file-left">
            <div class="file-icon" aria-hidden="true">
                ${file.icon || '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7h5l2 2h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3V7z" stroke="#6d8cff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
            </div>
        </div>
        <div class="file-info">
            <div class="file-name">${file.filename}</div>
            <div class="file-meta">
                <span>${UI.formatFileSize(file.fileSize)}</span>
                <span>${UI.formatDate(file.createdAt)}</span>
                ${shareInfo}
                ${shareCount}
            </div>
        </div>
        <div class="file-actions">
            <button class="btn icon-button" title="Download" onclick="downloadFile('${file.fileId}')">
                <span class="icon">${ICON_DOWNLOAD}</span>
                <span class="label">Download</span>
            </button>
            ${!isShared ? `
                <button class="btn icon-button" title="Share" onclick="openShareModal('${file.fileId}', '${file.filename}')">
                    <span class="icon">${ICON_SHARE}</span>
                    <span class="label">Share</span>
                </button>
                <button class="btn icon-button danger" title="Delete" onclick="deleteFile('${file.fileId}')">
                    <span class="icon">${ICON_DELETE}</span>
                    <span class="label">Delete</span>
                </button>
            ` : ''}
        </div>
    `;
    
    return div;
}

async function downloadFile(fileId) {
    try {
        UI.showLoading('Preparing download...');

        // Get file metadata and download URL
        const fileData = await API.getFile(fileId);
        
        // If we don't have the private key in memory, we need it for decryption
        if (!privateKey) {
            const password = prompt('Enter your password to decrypt the file:');
            if (!password) {
                UI.hideLoading();
                return;
            }

            // Decrypt private key
            const encryptedPrivateKey = CryptoUtils.base64ToArrayBuffer(currentUser.encryptedPrivateKey);
            const salt = CryptoUtils.base64ToArrayBuffer(currentUser.salt);
            const iv = CryptoUtils.base64ToArrayBuffer(currentUser.iv);

            const aesKey = await CryptoUtils.deriveKeyFromPassword(password, salt);
            const decryptedPrivateKeyData = await CryptoUtils.decryptWithAES(
                encryptedPrivateKey, 
                aesKey, 
                iv
            );

            privateKey = await CryptoUtils.importPrivateKey(decryptedPrivateKeyData);
        }

        UI.showLoading('Downloading file...');

        // Download encrypted file
        const response = await fetch(fileData.downloadUrl);
        const encryptedFileData = await response.arrayBuffer();

        UI.showLoading('Decrypting file...');

        // Decrypt AES key
        const encryptedAESKey = CryptoUtils.base64ToArrayBuffer(fileData.encryptedKey);
        const aesKey = await CryptoUtils.decryptAESKey(encryptedAESKey, privateKey);

        // Decrypt file
        const iv = CryptoUtils.base64ToArrayBuffer(fileData.iv);
        const decryptedFileData = await CryptoUtils.decryptWithAES(
            encryptedFileData, 
            aesKey, 
            iv
        );

        // Create download link
        const blob = new Blob([decryptedFileData], { type: fileData.contentType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileData.filename;
        a.click();
        URL.revokeObjectURL(url);

        UI.hideLoading();
        UI.showToast('File downloaded successfully!');

    } catch (error) {
        UI.hideLoading();
        UI.showToast(`Failed to download file: ${error.message}`, 'error');
    }
}

function openShareModal(fileId, filename) {
    currentShareFileId = fileId;
    const modal = document.getElementById('shareModal');
    const filenameEl = document.getElementById('shareFileName');
    
    if (filenameEl) filenameEl.textContent = filename;
    if (modal) modal.classList.remove('hidden');
}

function closeShareModal() {
    currentShareFileId = null;
    const modal = document.getElementById('shareModal');
    if (modal) modal.classList.add('hidden');
    
    // Reset form
    document.getElementById('makePublic').checked = false;
    document.getElementById('shareWithUsers').value = '';
}

async function updateFileSharing() {
    if (!currentShareFileId) return;

    try {
        const isPublic = document.getElementById('makePublic').checked;
        const shareWithUsers = document.getElementById('shareWithUsers').value
            .split(',')
            .map(u => u.trim())
            .filter(u => u.length > 0);

        await API.shareFile(currentShareFileId, {
            isPublic,
            sharedWith: shareWithUsers
        });

        UI.showToast('File sharing updated successfully!');
        closeShareModal();
        await loadFiles();

    } catch (error) {
        UI.showToast(`Failed to update sharing: ${error.message}`, 'error');
    }
}

async function deleteFile(fileId) {
    if (!confirm('Are you sure you want to delete this file? This action cannot be undone.')) {
        return;
    }

    try {
        UI.showLoading('Deleting file...');
        await API.deleteFile(fileId);
        UI.hideLoading();
        UI.showToast('File deleted successfully!');
        await loadFiles();

    } catch (error) {
        UI.hideLoading();
        UI.showToast(`Failed to delete file: ${error.message}`, 'error');
    }
}

async function showSharedFiles() {
    try {
        const filesSection = document.getElementById('filesSection');
        const sharedFilesSection = document.getElementById('sharedFilesSection');
        
        if (filesSection) filesSection.classList.add('hidden');
        if (sharedFilesSection) sharedFilesSection.classList.remove('hidden');

        UI.showLoading('Loading shared files...');

        const sharedFiles = await API.getSharedFiles();
        const sharedFilesList = document.getElementById('sharedFilesList');
        const noSharedFiles = document.getElementById('noSharedFiles');

        if (sharedFilesList) sharedFilesList.innerHTML = '';

        if (sharedFiles.length === 0) {
            if (noSharedFiles) noSharedFiles.classList.remove('hidden');
        } else {
            if (noSharedFiles) noSharedFiles.classList.add('hidden');
            sharedFiles.forEach(file => {
                const fileElement = createFileElement(file, true);
                if (sharedFilesList) sharedFilesList.appendChild(fileElement);
            });
        }

        UI.hideLoading();

    } catch (error) {
        UI.hideLoading();
        UI.showToast(`Failed to load shared files: ${error.message}`, 'error');
    }
}

function hideSharedFiles() {
    const filesSection = document.getElementById('filesSection');
    const sharedFilesSection = document.getElementById('sharedFilesSection');
    
    if (sharedFilesSection) sharedFilesSection.classList.add('hidden');
    if (filesSection) filesSection.classList.remove('hidden');
}

// Initialize app based on current page
document.addEventListener('DOMContentLoaded', () => {
    // Set up global error handling
    window.addEventListener('error', (event) => {
        console.error('Global error:', event.error);
        UI.hideLoading();
    });

    /*
     * Dashboard parallax: subtle, low-cost movement of decorative ornaments
     * - Only activates if `.bg-ornaments` exists (dashboard page)
     * - Uses requestAnimationFrame for smooth updates and low CPU
     */
    function setupDashboardParallax() {
        const container = document.querySelector('.bg-ornaments');
        if (!container) return;

        const orb1 = container.querySelector('.orb-1');
        const orb2 = container.querySelector('.orb-2');
        const orb3 = container.querySelector('.orb-3');
        const grid = container.querySelector('.pattern-grid');

        // target positions updated on pointer move
        let tx = 0, ty = 0;
        let ax = 0, ay = 0;
        let rafId = null;

        // multiplier strengths for each element (smaller = subtler)
        // Increased values for a stronger effect per user's request
        const strengths = {
            orb1: 0.06,
            orb2: 0.09,
            orb3: 0.12,
            grid: 0.035
        };

        function onPointer(e) {
            const rect = container.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const px = (e.clientX || (e.touches && e.touches[0].clientX) || cx) - cx;
            const py = (e.clientY || (e.touches && e.touches[0].clientY) || cy) - cy;

            // normalize by half of container size
            tx = (px / (rect.width / 2));
            ty = (py / (rect.height / 2));

            // start RAF loop if not running
            if (!rafId) rafId = requestAnimationFrame(animate);
        }

        function animate() {
            // ease towards target (snappier for stronger feel)
            ax += (tx - ax) * 0.12;
            ay += (ty - ay) * 0.12;

            // apply transforms — larger multipliers give a stronger, more noticeable parallax
            if (orb1) orb1.style.transform = `translate3d(${ -ax * strengths.orb1 * 120 }px, ${ -ay * strengths.orb1 * 96 }px, 0) scale(1.03)`;
            if (orb2) orb2.style.transform = `translate3d(${ -ax * strengths.orb2 * 100 }px, ${ -ay * strengths.orb2 * 84 }px, 0) scale(1.03)`;
            if (orb3) orb3.style.transform = `translate3d(${ -ax * strengths.orb3 * 92 }px, ${ -ay * strengths.orb3 * 88 }px, 0) scale(1.035)`;
            if (grid) grid.style.transform = `translate3d(${ ax * strengths.grid * 48 }px, ${ ay * strengths.grid * 42 }px, 0) rotate(${ax * 4}deg)`;

            // continue RAF
            rafId = requestAnimationFrame(animate);
        }

        // pointer and touch
        window.addEventListener('mousemove', onPointer, { passive: true });
        window.addEventListener('touchmove', onPointer, { passive: true });

        // reduce motion support: disable on prefers-reduced-motion
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mq && mq.matches) {
            // remove listeners and reset transforms
            window.removeEventListener('mousemove', onPointer);
            window.removeEventListener('touchmove', onPointer);
            [orb1, orb2, orb3, grid].forEach(el => { if (el) el.style.transform = ''; });
            if (rafId) cancelAnimationFrame(rafId);
            rafId = null;
        }

        // gently reset on mouseleave to avoid stuck offsets
        container.addEventListener('mouseleave', () => {
            tx = 0; ty = 0;
        });

        // cleanup if navigating away
        window.addEventListener('pagehide', () => {
            window.removeEventListener('mousemove', onPointer);
            window.removeEventListener('touchmove', onPointer);
            if (rafId) cancelAnimationFrame(rafId);
        });
    }
    window.addEventListener('unhandledrejection', (event) => {
        console.error('Unhandled promise rejection:', event.reason);
        UI.hideLoading();
    });
});