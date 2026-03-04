const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { 
  DynamoDBDocumentClient, 
  GetCommand, 
  PutCommand, 
  DeleteCommand,
  UpdateCommand,
  QueryCommand
} = require('@aws-sdk/lib-dynamodb');
const { withAuth } = require('../../common/middleware');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for liking/unliking a comment (toggle)
 * @param {Object} event - API Gateway event with user info added by auth middleware
 * @returns {Object} - API Gateway response
 */
const handler = async (event) => {
  const userId = event.user?.id;
  const username = event.user?.username;
  
  try {
    // Get comment ID from path parameter
    const commentId = event.pathParameters?.commentId;
    
    if (!commentId) {
      console.warn('Like comment failed: Missing comment ID', {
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
        body: JSON.stringify({ message: 'Missing comment ID' }),
      };
    }
    
    const commentsTableName = process.env.COMMENTS_TABLE;
    const commentLikesTableName = process.env.COMMENT_LIKES_TABLE;
    
    if (!commentsTableName || !commentLikesTableName) {
      console.error('Like comment failed: Missing environment variables', {
        userId,
        username,
        commentId,
        hasCommentsTable: !!commentsTableName,
        hasCommentLikesTable: !!commentLikesTableName,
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

    // Check if the comment exists
    const getCommentCommand = new GetCommand({
      TableName: commentsTableName,
      Key: { id: commentId }
    });
    
    let commentResult;
    try {
      commentResult = await ddbDocClient.send(getCommentCommand);
    } catch (dbError) {
      console.error('Like comment failed: Database error while fetching comment', {
        userId,
        username,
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
        body: JSON.stringify({ message: 'Failed to process like request. Please try again.' }),
      };
    }

    if (!commentResult.Item) {
      console.warn('Like comment failed: Comment not found', {
        userId,
        username,
        commentId,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 404,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment not found' }),
      };
    }

    // Check if user has already liked this comment
    const queryCommand = new QueryCommand({
      TableName: commentLikesTableName,
      KeyConditionExpression: 'userId = :userId AND commentId = :commentId',
      ExpressionAttributeValues: {
        ':userId': userId,
        ':commentId': commentId
      }
    });
    
    let existingLikeResult;
    try {
      existingLikeResult = await ddbDocClient.send(queryCommand);
    } catch (queryError) {
      console.error('Like comment failed: Database error while checking existing like', {
        userId,
        username,
        commentId,
        error: queryError.message,
        errorCode: queryError.name,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Failed to process like request. Please try again.' }),
      };
    }
    
    const hasLiked = existingLikeResult.Items && existingLikeResult.Items.length > 0;

    let liked;
    let updateExpression;
    
    if (hasLiked) {
      // Unlike: delete like record and decrement count
      const deleteCommand = new DeleteCommand({
        TableName: commentLikesTableName,
        Key: {
          userId,
          commentId
        }
      });
      
      try {
        await ddbDocClient.send(deleteCommand);
      } catch (deleteError) {
        console.error('Like comment failed: Database error while deleting like', {
          userId,
          username,
          commentId,
          error: deleteError.message,
          errorCode: deleteError.name,
          timestamp: new Date().toISOString()
        });
        return {
          statusCode: 500,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': true,
          },
          body: JSON.stringify({ message: 'Failed to unlike comment. Please try again.' }),
        };
      }
      
      updateExpression = 'SET likesCount = if_not_exists(likesCount, :one) - :one';
      liked = false;
    } else {
      // Like: create like record and increment count
      const timestamp = new Date().toISOString();
      
      const putCommand = new PutCommand({
        TableName: commentLikesTableName,
        Item: {
          userId,
          commentId,
          createdAt: timestamp
        }
      });
      
      try {
        await ddbDocClient.send(putCommand);
      } catch (putError) {
        console.error('Like comment failed: Database error while creating like', {
          userId,
          username,
          commentId,
          error: putError.message,
          errorCode: putError.name,
          timestamp: new Date().toISOString()
        });
        return {
          statusCode: 500,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': true,
          },
          body: JSON.stringify({ message: 'Failed to like comment. Please try again.' }),
        };
      }
      
      updateExpression = 'SET likesCount = if_not_exists(likesCount, :zero) + :one';
      liked = true;
    }

    // Update comment like count atomically
    const updateCommand = new UpdateCommand({
      TableName: commentsTableName,
      Key: { id: commentId },
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: {
        ':zero': 0,
        ':one': 1
      },
      ReturnValues: 'ALL_NEW'
    });
    
    let updatedComment;
    try {
      updatedComment = await ddbDocClient.send(updateCommand);
    } catch (updateError) {
      console.error('Like comment failed: Database error while updating like count', {
        userId,
        username,
        commentId,
        liked,
        error: updateError.message,
        errorCode: updateError.name,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Failed to update like count. Please try again.' }),
      };
    }

    console.info('Comment like toggled successfully', {
      userId,
      username,
      commentId,
      liked,
      likesCount: updatedComment.Attributes.likesCount,
      timestamp: new Date().toISOString()
    });

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({ 
        message: liked ? 'Comment liked successfully' : 'Comment unliked successfully',
        liked,
        likesCount: updatedComment.Attributes.likesCount
      }),
    };
  } catch (error) {
    console.error('Like comment failed: Unexpected error', {
      userId,
      username,
      commentId: event.pathParameters?.commentId,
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
