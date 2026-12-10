# Role-Based E-Commerce Platform

A full-stack role-based e-commerce web application built with React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT authentication, Cloudinary media uploads, and Razorpay Test Mode payments.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router, Axios, Lucide Icons
- **Backend:** Node.js, Express.js, Mongoose
- **Authentication:** JWT + bcryptjs
- **Media Storage:** Cloudinary
- **Payments:** Razorpay (Test Mode)
- **Deployment Targets:** Render (Backend), Vercel (Frontend)

## Project Architecture

```text
ecommerce-platform/
├── backend/
│   ├── src/
│   │   ├── config/        # Environment and MongoDB connection setup
│   │   ├── controllers/   # Request handlers
│   │   ├── middleware/    # Auth, role, upload, and error middleware
│   │   ├── models/        # Mongoose schemas
│   │   ├── routes/        # Express API route definitions
│   │   ├── services/      # External integrations and business logic
│   │   ├── utils/         # Shared helper utilities
│   │   ├── app.js         # Express application setup
│   │   └── server.js      # HTTP server bootstrap
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/    # Reusable UI components
│   │   ├── context/       # React context providers
│   │   ├── hooks/         # Custom React hooks
│   │   ├── layouts/       # Page layout wrappers
│   │   ├── pages/         # Route-level views
│   │   ├── services/      # API service modules
│   │   ├── utils/         # Frontend helpers
│   │   ├── App.jsx        # Router configuration
│   │   ├── index.css      # Tailwind CSS entry
│   │   └── main.jsx       # React entry point
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── .gitignore
└── README.md
```

## Local Setup

### 1. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
# Update .env with your MongoDB URI, JWT secret, Cloudinary, and Razorpay test credentials
npm run dev
```

Health check endpoint: `GET http://localhost:5000/api/health`

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
# Update .env if your backend API URL differs
npm run dev
```

Frontend dev server: `http://localhost:5173`
