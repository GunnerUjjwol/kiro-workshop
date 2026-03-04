const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');
const { withAuth } = require('../../common/middleware');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for creating a new comment on a post
 * @param {Object} event - API Gateway event with user info added by auth middleware
 * @returns {Object} - API Gateway response
 */
const handler = async (event) => {
  const userId = event.user?.id;
  const username = event.user?.username;
  
  try {
    // Get post ID from path parameter
    const postId = event.pathParameters?.postId;
    
    if (!postId) {
      console.warn('Create comment failed: Missing post ID', {
        userId,
        username,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Missing post ID' }),
      };
    }

    if (!event.body) {
      console.warn('Create comment failed: Missing request body', {
        userId,
        username,
        postId,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Missing request body' }),
      };
    }

    let parsedBody;
    try {
      parsedBody = JSON.parse(event.body);
    } catch (parseError) {
      console.warn('Create comment failed: Invalid JSON in request body', {
        userId,
        username,
        postId,
        error: parseError.message,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Invalid request body format' }),
      };
    }

    const { text } = parsedBody;
    
    // Validate comment text - non-empty
    if (!text || text.trim() === '') {
      console.warn('Create comment failed: Empty comment text', {
        userId,
        username,
        postId,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment text cannot be empty' }),
      };
    }
    
    // Validate comment text - max 500 characters
    const MAX_COMMENT_LENGTH = 500;
    if (text.length > MAX_COMMENT_LENGTH) {
      console.warn('Create comment failed: Comment text exceeds maximum length', {
        userId,
        username,
        postId,
        textLength: text.length,
        maxLength: MAX_COMMENT_LENGTH,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: `Comment cannot exceed ${MAX_COMMENT_LENGTH} characters` }),
      };
    }
    
    const commentsTableName = process.env.COMMENTS_TABLE;
    const postsTableName = process.env.POSTS_TABLE;
    
    if (!commentsTableName || !postsTableName) {
      console.error('Create comment failed: Missing environment variables', {
        userId,
        username,
        postId,
        hasCommentsTable: !!commentsTableName,
        hasPostsTable: !!postsTableName,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Server configuration error' }),
      };
    }

    // Create comment
    const commentId = uuidv4();
    const timestamp = new Date().toISOString();
    
    const comment = {
      id: commentId,
      postId,
      userId: event.user.id,
      text,
      createdAt: timestamp,
      likesCount: 0,
    };

    // Persist comment to CommentsTable
    const putCommand = new PutCommand({
      TableName: commentsTableName,
      Item: comment,
    });
    
    try {
      await ddbDocClient.send(putCommand);
    } catch (dbError) {
      console.error('Create comment failed: Database error while creating comment', {
        userId,
        username,
        postId,
        commentId,
        error: dbError.message,
        errorCode: dbError.name,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Failed to create comment. Please try again.' }),
      };
    }

    // Atomically increment post commentsCount
    const updateCommand = new UpdateCommand({
      TableName: postsTableName,
      Key: { id: postId },
      UpdateExpression: 'SET commentsCount = if_not_exists(commentsCount, :zero) + :one',
      ExpressionAttributeValues: {
        ':zero': 0,
        ':one': 1,
      },
    });
    
    try {
      await ddbDocClient.send(updateCommand);
    } catch (updateError) {
      console.error('Create comment failed: Database error while updating post comment count', {
        userId,
        username,
        postId,
        commentId,
        error: updateError.message,
        errorCode: updateError.name,
        timestamp: new Date().toISOString()
      });
      // Comment was created but count update failed - log but don't fail the request
      // The count can be corrected later
    }

    console.info('Comment created successfully', {
      userId,
      username,
      postId,
      commentId,
      textLength: text.length,
      timestamp: new Date().toISOString()
    });

    return {
      statusCode: 201,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'Comment created successfully',
        comment,
      }),
    };
  } catch (error) {
    console.error('Create comment failed: Unexpected error', {
      userId,
      username,
      postId: event.pathParameters?.postId,
      error: error.message,
      errorCode: error.name,
      stack: error.stack,
      timestamp: new Date().toISOString()
    });
    
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'An unexpected error occurred. Please try again.',
      }),
    };
  }
};

// Export the handler wrapped with authentication middleware
exports.handler = withAuth(handler);
