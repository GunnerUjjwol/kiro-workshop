# Project Structure

## Root Level
```
micro-blogging-app/
├── frontend/              # React SPA application
├── backend/               # AWS Lambda functions
├── infrastructure/        # AWS CDK infrastructure code
├── package.json          # Root workspace configuration
├── DESIGN_LANGUAGE.md    # UI/UX design system
└── .kiro/                # Kiro configuration
    └── steering/         # Steering documents
```

## Frontend (`frontend/`)
React TypeScript application built with Vite.

```
frontend/
├── src/
│   ├── main.tsx              # Application entry point
│   ├── App.tsx               # Root component
│   ├── App.css               # Global styles
│   ├── index.css             # Base styles
│   ├── vite-env.d.ts         # Vite type definitions
│   ├── components/           # Reusable UI components
│   │   ├── ApiUrlDisplay.tsx
│   │   └── ErrorBoundary.tsx
│   ├── contexts/             # React context providers
│   │   └── AuthContext.tsx   # Authentication state
│   ├── pages/                # Page components (route-based)
│   │   ├── Login.tsx
│   │   ├── Register.tsx
│   │   ├── Feed.tsx
│   │   ├── CreatePost.tsx
│   │   └── Profile.tsx
│   ├── services/             # API communication
│   │   └── api.ts            # API client and endpoints
│   └── types/                # TypeScript type definitions
│       ├── user.ts           # User-related types
│       └── post.ts           # Post-related types
├── index.html                # HTML template
├── package.json              # Frontend dependencies
├── tsconfig.json             # TypeScript configuration
├── tsconfig.node.json        # TypeScript config for build tools
├── vite.config.ts            # Vite build configuration
├── playwright.config.ts      # E2E test configuration
├── .eslintrc.js              # ESLint configuration
├── .env                      # Environment variables (local)
├── .env.example              # Environment template
└── .gitignore                # Git ignore rules
```

### Frontend Key Files
- **App.tsx**: Main application component with routing
- **AuthContext.tsx**: Global authentication state management
- **api.ts**: Centralized API client for backend communication
- **pages/**: Route-based page components (Login, Register, Feed, Profile, CreatePost)
- **components/**: Reusable UI components (ErrorBoundary, ApiUrlDisplay)
- **types/**: Shared TypeScript interfaces (User, Post)

## Backend (`backend/`)
AWS Lambda functions organized by domain.

```
backend/
├── src/
│   ├── common/
│   │   └── middleware.js     # Shared middleware (CORS, auth, etc.)
│   ├── functions/
│   │   ├── hello.ts          # Example Lambda function
│   │   ├── auth/
│   │   │   ├── login.js      # Login handler
│   │   │   └── register.js   # Registration handler
│   │   ├── posts/
│   │   │   ├── createPost.js
│   │   │   ├── getPosts.js
│   │   │   └── likePost.js
│   │   ├── users/
│   │   │   ├── getProfile.js
│   │   │   ├── updateProfile.js
│   │   │   ├── followUser.js
│   │   │   ├── unfollowUser.js
│   │   │   └── checkFollowing.js
│   │   └── monitoring/
│   │       └── emitCustomMetrics.js
│   └── dist/                 # Compiled JavaScript (generated)
├── scripts/
│   ├── deploy.sh             # Deployment script
│   ├── deploy-backend.sh     # Backend-specific deployment
│   └── prepare-lambda-packages.sh  # Lambda packaging
├── package.json              # Backend dependencies
├── tsconfig.json             # TypeScript configuration
└── lambda-deployment.zip     # Generated deployment package
```

### Backend Organization
- **auth/**: Authentication-related Lambda functions
- **posts/**: Post CRUD and interaction operations
- **users/**: User profile and social operations
- **monitoring/**: CloudWatch metrics and monitoring
- **common/middleware.js**: Shared utilities (CORS, error handling, auth validation)

### Lambda Function Pattern
Each function is a separate Lambda handler:
- Receives API Gateway event
- Processes request
- Interacts with DynamoDB via AWS SDK
- Returns formatted response

## Infrastructure (`infrastructure/`)
AWS CDK infrastructure as code.

```
infrastructure/
├── lib/
│   └── app-stack.ts          # Main CDK stack definition
├── bin/                      # CDK app entry point
├── cdk.json                  # CDK configuration
├── package.json              # Infrastructure dependencies
└── tsconfig.json             # TypeScript configuration
```

### Infrastructure Components
- **app-stack.ts**: Defines all AWS resources:
  - Lambda functions
  - DynamoDB tables
  - Cognito user pool
  - S3 bucket for frontend
  - CloudFront distribution
  - API Gateway
  - IAM roles and policies

## Design System
- **DESIGN_LANGUAGE.md**: Comprehensive design system including:
  - Color palette (purple accent, light theme)
  - Typography system
  - Spacing scale
  - Component specifications
  - Responsive breakpoints
  - Accessibility guidelines

## Key Architectural Patterns

### Frontend Architecture
- **Component-Based**: Reusable React components
- **Context API**: Global state management (authentication)
- **Page-Based Routing**: React Router for navigation
- **Service Layer**: Centralized API communication
- **Type Safety**: TypeScript for all components

### Backend Architecture
- **Serverless**: AWS Lambda functions
- **Domain-Driven**: Functions organized by business domain
- **Middleware Pattern**: Shared middleware for cross-cutting concerns
- **Event-Driven**: API Gateway triggers Lambda functions

### Data Flow
1. Frontend sends HTTP request via `api.ts`
2. API Gateway routes to appropriate Lambda function
3. Lambda processes request, validates with Cognito if needed
4. Lambda queries/updates DynamoDB
5. Lambda returns response to frontend
6. Frontend updates UI with response data

## File Naming Conventions
- **Components**: PascalCase (e.g., `ErrorBoundary.tsx`)
- **Pages**: PascalCase (e.g., `CreatePost.tsx`)
- **Services**: camelCase (e.g., `api.ts`)
- **Types**: camelCase (e.g., `user.ts`)
- **Lambda Functions**: camelCase (e.g., `createPost.js`)
- **Styles**: Match component name (e.g., `App.css`)

## Environment & Configuration
- **Frontend .env**: API endpoint configuration
- **Backend**: Environment variables via Lambda/CloudFormation
- **Infrastructure**: CDK context and stack outputs
- **Deployment**: AWS credentials and region configuration

## Build Artifacts
- **Frontend**: `frontend/dist/` - Built SPA files
- **Backend**: `backend/dist/` - Compiled Lambda functions
- **Deployment**: `backend/lambda-deployment.zip` - Lambda package
