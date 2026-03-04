# Technology Stack

## Build System & Package Management
- **Monorepo**: Yarn workspaces (root `package.json` defines workspaces: frontend, backend, infrastructure)
- **Package Manager**: Yarn (v1 or v3 based on lock file)
- **Node Version**: Compatible with modern Node.js (18+)

## Frontend Stack
- **Framework**: React 18.2.0
- **Language**: TypeScript 5.0.2
- **Build Tool**: Vite 4.4.5
- **Routing**: React Router DOM 6.16.0
- **Styling**: CSS (custom properties/variables, no CSS-in-JS framework)
- **Testing**: Playwright for E2E tests
- **Linting**: ESLint with TypeScript support

### Frontend Commands
```bash
# Development
yarn start:frontend          # Start dev server (Vite)

# Build
yarn build:frontend          # TypeScript compile + Vite build

# Testing
yarn test:e2e               # Run Playwright tests
yarn test:e2e:ui            # Run tests with UI
yarn test:e2e:headed        # Run tests in headed mode

# Code Quality
yarn lint                   # Run ESLint (strict, no warnings allowed)
```

## Backend Stack
- **Runtime**: Node.js (JavaScript/TypeScript)
- **Deployment**: AWS Lambda
- **Database**: DynamoDB (via AWS SDK)
- **Authentication**: AWS Cognito
- **AWS SDKs**:
  - `@aws-sdk/client-cognito-identity-provider` - User authentication
  - `@aws-sdk/client-dynamodb` - Database operations
  - `@aws-sdk/lib-dynamodb` - DynamoDB document client
- **Utilities**: uuid for ID generation
- **Testing**: Jest (configured but minimal setup)

### Backend Commands
```bash
# Build
yarn build:backend          # Copy src to dist, remove .ts files

# Deployment
yarn deploy                 # Build and create lambda-deployment.zip
yarn deploy-with-deps       # Build, install deps, create zip
```

### Backend Structure
- Lambda functions organized by domain: `auth/`, `posts/`, `users/`, `monitoring/`
- Each function is a separate Lambda handler
- Shared middleware in `common/middleware.js`
- TypeScript source files compiled to JavaScript for Lambda

## Infrastructure Stack
- **IaC Framework**: AWS CDK 2.94.0
- **Language**: TypeScript
- **AWS Services**:
  - Lambda (compute)
  - DynamoDB (database)
  - Cognito (authentication)
  - S3 (static hosting)
  - CloudFront (CDN)
  - CloudFormation (stack management)

### Infrastructure Commands
```bash
# Development
yarn watch                  # Watch TypeScript changes
yarn cdk                    # CDK CLI access

# Deployment
yarn deploy:infra           # Deploy infrastructure stack
yarn diff                   # Show infrastructure changes
```

## Common Commands (Root Level)
```bash
# Development
yarn start:frontend         # Start frontend dev server
yarn start:backend          # Start backend (local testing)

# Building
yarn build:frontend         # Build frontend for production
yarn build:backend          # Build backend for Lambda

# Deployment (Full Pipeline)
yarn deploy                 # Build backend → Deploy infra → Deploy frontend → Invalidate CDN
yarn deploy:frontend        # Build frontend and sync to S3
yarn invalidate:cdn         # Invalidate CloudFront cache
```

## Code Quality Standards
- **Linting**: ESLint with strict configuration (no warnings allowed)
- **Type Safety**: TypeScript with strict mode
- **Testing**: E2E tests with Playwright for critical user flows
- **Build**: TypeScript compilation required before deployment

## Environment Configuration
- Frontend: `.env` and `.env.example` for API configuration
- Backend: Environment variables via Lambda/CloudFormation
- Infrastructure: CDK context and stack outputs

## Deployment Pipeline
1. Build backend (TypeScript → JavaScript)
2. Deploy infrastructure (CDK)
3. Build frontend (TypeScript + Vite)
4. Sync frontend to S3
5. Invalidate CloudFront cache

## Key Dependencies to Know
- **React**: UI framework and component model
- **Vite**: Fast build tool and dev server
- **AWS SDK v3**: Modular AWS service clients
- **TypeScript**: Type safety across all layers
- **Playwright**: Browser automation for E2E testing
