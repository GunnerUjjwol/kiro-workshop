const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { 
  DynamoDBDocumentClient, 
  GetCommand, 
  DeleteCommand,
  UpdateCommand,
  QueryCommand,
  BatchWriteCommand
} = require('@aws-sdk/lib-dynamodb');
const { withAuth } = require('../../common/middleware');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for deleting a comment (author only)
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
      console.warn('Delete comment failed: Missing comment ID', {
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
    const postsTableName = process.env.POSTS_TABLE;
    
    if (!commentsTableName || !commentLikesTableName || !postsTableName) {
      console.error('Delete comment failed: Missing environment variables', {
        userId,
        username,
        commentId,
        hasCommentsTable: !!commentsTableName,
        hasCommentLikesTable: !!commentLikesTableName,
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

    // Retrieve the comment
    const getCommentCommand = new GetCommand({
      TableName: commentsTableName,
      Key: { id: commentId }
    });
    
    let commentResult;
    try {
      commentResult = await ddbDocClient.send(getCommentCommand);
    } catch (dbError) {
      console.error('Delete comment failed: Database error while fetching comment', {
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
        body: JSON.stringify({ message: 'Failed to delete comment. Please try again.' }),
      };
    }

    if (!commentResult.Item) {
      console.warn('Delete comment failed: Comment not found', {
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

    const comment = commentResult.Item;

    // Verify user is the comment author
    if (comment.userId !== userId) {
      console.warn('Delete comment failed: Authorization denied - user is not comment author', {
        userId,
        username,
        commentId,
        commentAuthorId: comment.userId,
        timestamp: new Date().toISOString()
      });
      return {
        statusCode: 403,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'You can only delete your own comments' }),
      };
    }

    // Delete associated like records from CommentLikesTable
    // Query all likes for this comment using commentId-index GSI
    const queryLikesCommand = new QueryCommand({
      TableName: commentLikesTableName,
      IndexName: 'commentId-index',
      KeyConditionExpression: 'commentId = :commentId',
      ExpressionAttributeValues: {
        ':commentId': commentId
      }
    });
    
    let likesResult;
    try {
      likesResult = await ddbDocClient.send(queryLikesCommand);
    } catch (queryError) {
      console.error('Delete comment failed: Database error while querying likes', {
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
        body: JSON.stringify({ message: 'Failed to delete comment. Please try again.' }),
      };
    }
    
    const likes = likesResult.Items || [];

    // Delete likes in batches if any exist
    if (likes.length > 0) {
      // DynamoDB BatchWrite supports up to 25 items per batch
      const batchSize = 25;
      for (let i = 0; i < likes.length; i += batchSize) {
        const batch = likes.slice(i, i + batchSize);
        const deleteRequests = batch.map(like => ({
          DeleteRequest: {
            Key: {
              userId: like.userId,
              commentId: like.commentId
            }
          }
        }));

        const batchWriteCommand = new BatchWriteCommand({
          RequestItems: {
            [commentLikesTableName]: deleteRequests
          }
        });

        try {
          await ddbDocClient.send(batchWriteCommand);
        } catch (batchError) {
          console.error('Delete comment failed: Database error while deleting likes batch', {
            userId,
            username,
            commentId,
            batchIndex: i,
            batchSize: batch.length,
            error: batchError.message,
            errorCode: batchError.name,
            timestamp: new Date().toISOString()
          });
          return {
            statusCode: 500,
            headers: {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Credentials': true,
            },
            body: JSON.stringify({ message: 'Failed to delete comment. Please try again.' }),
          };
        }
      }
    }

    // Delete the comment record
    const deleteCommentCommand = new DeleteCommand({
      TableName: commentsTableName,
      Key: { id: commentId }
    });
    
    try {
      await ddbDocClient.send(deleteCommentCommand);
    } catch (deleteError) {
      console.error('Delete comment failed: Database error while deleting comment', {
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
        body: JSON.stringify({ message: 'Failed to delete comment. Please try again.' }),
      };
    }

    // Atomically decrement post commentsCount
    const updateCommand = new UpdateCommand({
      TableName: postsTableName,
      Key: { id: comment.postId },
      UpdateExpression: 'SET commentsCount = if_not_exists(commentsCount, :one) - :one',
      ExpressionAttributeValues: {
        ':one': 1
      }
    });
    
    try {
      await ddbDocClient.send(updateCommand);
    } catch (updateError) {
      console.error('Delete comment failed: Database error while updating post comment count', {
        userId,
        username,
        commentId,
        postId: comment.postId,
        error: updateError.message,
        errorCode: updateError.name,
        timestamp: new Date().toISOString()
      });
      // Comment was deleted but count update failed - log but don't fail the request
      // The count can be corrected later
    }

    console.info('Comment deleted successfully', {
      userId,
      username,
      commentId,
      postId: comment.postId,
      likesDeleted: likes.length,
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
        message: 'Comment deleted successfully'
      }),
    };
  } catch (error) {
    console.error('Delete comment failed: Unexpected error', {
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
