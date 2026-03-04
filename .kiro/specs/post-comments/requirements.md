# Requirements Document: Post Comments Feature

## Introduction

The Post Comments feature enables users to add threaded comments to posts in their feed, fostering deeper engagement and discussion within the micro-blogging community. Users can create comments, view comment threads, and interact with comments through likes and deletion of their own comments. This feature integrates seamlessly with existing post, user, and feed functionality.

## Glossary

- **Comment**: A text message posted by a user in response to a post, containing the comment text, author information, timestamp, and like count
- **Comment_Thread**: The collection of all comments associated with a single post
- **Comment_Author**: The user who created the comment
- **Post_Owner**: The user who created the original post
- **Comment_Interaction**: Actions a user can perform on a comment (like, delete)
- **Feed**: The personalized view showing posts from followed users
- **Post**: The original content item that comments are attached to
- **User**: An authenticated user of the system
- **Like_Count**: The number of users who have liked a comment
- **Timestamp**: The date and time when a comment was created
- **Comment_ID**: A unique identifier for each comment
- **Post_ID**: A unique identifier for each post
- **User_ID**: A unique identifier for each user

## Requirements

### Requirement 1: Create Comment on Post

**User Story:** As a user, I want to add a comment to a post, so that I can share my thoughts and engage with other users' content.

#### Acceptance Criteria

1. WHEN a user views a post in their feed, THE Comment_System SHALL display a comment input field
2. WHEN a user enters comment text and submits, THE Comment_System SHALL create a new Comment with the user as Comment_Author, current timestamp, and zero initial likes
3. WHEN a Comment is successfully created, THE Comment_System SHALL add it to the Comment_Thread for that post
4. WHEN a Comment is successfully created, THE Comment_System SHALL display the new comment immediately in the Comment_Thread
5. IF the comment text is empty or contains only whitespace, THEN THE Comment_System SHALL reject the submission and display a validation error
6. IF the comment text exceeds 500 characters, THEN THE Comment_System SHALL reject the submission and display a character limit error
7. WHEN a user submits a comment, THE Comment_System SHALL persist the comment to DynamoDB with the Post_ID, Comment_ID, Comment_Author, comment text, and Timestamp

### Requirement 2: View Comments on Post

**User Story:** As a user, I want to view all comments on a post, so that I can see what others think about the content.

#### Acceptance Criteria

1. WHEN a user views a post, THE Comment_System SHALL retrieve and display all comments in the Comment_Thread for that post
2. WHEN displaying comments, THE Comment_System SHALL show them in chronological order (oldest first)
3. WHEN displaying a comment, THE Comment_System SHALL show the Comment_Author's name, profile picture, comment text, Timestamp, and Like_Count
4. WHEN a post has no comments, THE Comment_System SHALL display a message indicating no comments exist
5. WHEN a Comment_Thread contains more than 10 comments, THE Comment_System SHALL implement pagination or lazy loading to display comments efficiently
6. WHEN a user scrolls to view more comments, THE Comment_System SHALL load additional comments without reloading the entire post

### Requirement 3: Like Comment

**User Story:** As a user, I want to like comments, so that I can show appreciation for helpful or interesting responses.

#### Acceptance Criteria

1. WHEN a user views a comment, THE Comment_System SHALL display a like button for that comment
2. WHEN a user clicks the like button on a comment, THE Comment_System SHALL increment the Like_Count for that comment
3. WHEN a user clicks the like button on a comment they have already liked, THE Comment_System SHALL decrement the Like_Count (unlike action)
4. WHEN a user likes or unlikes a comment, THE Comment_System SHALL persist the change to DynamoDB
5. WHEN a user likes a comment, THE Comment_System SHALL update the Like_Count display immediately without requiring a page refresh
6. WHEN a user views a comment, THE Comment_System SHALL visually indicate whether the current user has liked that comment

### Requirement 4: Delete Own Comment

**User Story:** As a user, I want to delete my own comments, so that I can remove content I no longer want to share.

#### Acceptance Criteria

1. WHEN a user views a comment they authored, THE Comment_System SHALL display a delete button for that comment
2. WHEN a user views a comment authored by another user, THE Comment_System SHALL NOT display a delete button
3. WHEN a user clicks the delete button on their comment, THE Comment_System SHALL display a confirmation dialog
4. WHEN a user confirms deletion, THE Comment_System SHALL remove the comment from the Comment_Thread
5. WHEN a comment is deleted, THE Comment_System SHALL remove it from DynamoDB
6. WHEN a comment is deleted, THE Comment_System SHALL update the UI immediately to reflect the removal

### Requirement 5: Display Comment Count on Post

**User Story:** As a user, I want to see how many comments a post has, so that I can gauge the level of engagement.

#### Acceptance Criteria

1. WHEN a user views a post in the feed, THE Comment_System SHALL display the total number of comments on that post
2. WHEN a new comment is added to a post, THE Comment_System SHALL increment the comment count display
3. WHEN a comment is deleted from a post, THE Comment_System SHALL decrement the comment count display
4. WHEN a post has zero comments, THE Comment_System SHALL display "0 comments" or similar indicator

### Requirement 6: Retrieve Comments for Post

**User Story:** As a backend service, I need to retrieve all comments for a post, so that I can display them to users.

#### Acceptance Criteria

1. WHEN the backend receives a request for comments on a Post_ID, THE Comment_Service SHALL query DynamoDB for all comments with that Post_ID
2. WHEN comments are retrieved, THE Comment_Service SHALL return them sorted by Timestamp in ascending order
3. WHEN no comments exist for a post, THE Comment_Service SHALL return an empty list
4. WHEN retrieving comments, THE Comment_Service SHALL include Comment_ID, Comment_Author, comment text, Timestamp, and Like_Count for each comment
5. WHEN retrieving comments, THE Comment_Service SHALL complete the request within 500ms for posts with up to 1000 comments

### Requirement 7: Persist Comment Data

**User Story:** As a system, I need to store comment data durably, so that comments are not lost.

#### Acceptance Criteria

1. WHEN a comment is created, THE Comment_Service SHALL store it in DynamoDB with a unique Comment_ID
2. WHEN a comment is stored, THE Comment_Service SHALL include Post_ID, Comment_Author (User_ID), comment text, Timestamp, and initial Like_Count of zero
3. WHEN a comment is updated (likes added/removed), THE Comment_Service SHALL update the corresponding record in DynamoDB
4. WHEN a comment is deleted, THE Comment_Service SHALL remove the corresponding record from DynamoDB
5. WHEN storing a comment, THE Comment_Service SHALL use Post_ID as the partition key and Comment_ID as the sort key in DynamoDB

### Requirement 8: Validate Comment Author

**User Story:** As a system, I need to verify that only authenticated users can create comments, so that I maintain data integrity and security.

#### Acceptance Criteria

1. WHEN a user attempts to create a comment, THE Comment_Service SHALL verify the user is authenticated via AWS Cognito
2. IF a user is not authenticated, THEN THE Comment_Service SHALL reject the request and return a 401 Unauthorized error
3. WHEN a user attempts to delete a comment, THE Comment_Service SHALL verify the user is the Comment_Author
4. IF a user attempts to delete a comment they did not author, THEN THE Comment_Service SHALL reject the request and return a 403 Forbidden error
5. WHEN a user attempts to like a comment, THE Comment_Service SHALL verify the user is authenticated
6. IF a user is not authenticated, THEN THE Comment_Service SHALL reject the like request and return a 401 Unauthorized error

### Requirement 9: Handle Comment Errors Gracefully

**User Story:** As a user, I want clear error messages when something goes wrong, so that I understand what happened and how to proceed.

#### Acceptance Criteria

1. IF a comment creation request fails, THEN THE Comment_System SHALL display a user-friendly error message
2. IF a comment retrieval request fails, THEN THE Comment_System SHALL display a message indicating comments could not be loaded
3. IF a comment deletion request fails, THEN THE Comment_System SHALL display a message indicating the comment could not be deleted
4. IF a like/unlike request fails, THEN THE Comment_System SHALL revert the UI change and display an error message
5. WHEN an error occurs, THE Comment_System SHALL log the error details for debugging purposes
6. WHEN an error occurs, THE Comment_System SHALL not leave the UI in an inconsistent state

### Requirement 10: Comment Notification (Optional)

**User Story:** As a user, I want to be notified when someone comments on my post, so that I can engage in the conversation.

#### Acceptance Criteria

1. WHERE notifications are enabled, WHEN a user receives a comment on their post, THE Notification_System SHALL create a notification
2. WHERE notifications are enabled, THE Notification_System SHALL display the notification to the Post_Owner
3. WHERE notifications are enabled, THE Notification_System SHALL include the Comment_Author's name and a preview of the comment text

