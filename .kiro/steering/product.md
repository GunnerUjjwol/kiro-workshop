# Product Overview

## Micro Blogging App

A modern social media platform for sharing short-form content with other users. The app enables users to create posts, follow other users, like posts, and view a personalized feed.

### Core Features
- **User Authentication**: Register and login with secure credential management
- **Post Creation**: Create and share short-form posts with the community
- **Social Interactions**: Like posts and follow/unfollow other users
- **User Profiles**: View user profiles with follower information and post history
- **Feed**: Personalized feed showing posts from followed users
- **Post Discovery**: Browse and interact with posts from the community

### Target Users
- Social media enthusiasts
- Content creators
- Community-driven users

### Key User Flows
1. **Authentication**: Register → Login → Access app
2. **Content Creation**: Create post → Share with followers
3. **Social Discovery**: Browse feed → Like posts → Follow users
4. **Profile Management**: View profile → Update profile → Manage followers

### Architecture
- **Frontend**: React-based SPA with TypeScript
- **Backend**: AWS Lambda serverless functions
- **Database**: DynamoDB for data persistence
- **Infrastructure**: AWS CDK for infrastructure as code
- **Deployment**: AWS S3 + CloudFront for frontend, Lambda for backend
