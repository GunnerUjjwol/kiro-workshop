const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand, BatchGetCommand } = require('@aws-sdk/lib-dynamodb');
const { withAuth } = require('../../common/middleware');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for retrieving comments for a post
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
      console.warn('Get comments failed: Missing post ID', {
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

    // Extract pagination parameters
    let limit = 10;
    if (event.queryStringParameters?.limit) {
      const parsedLimit = parseInt(event.queryStringParameters.limit, 10);
      if (isNaN(parsedLimit) || parsedLimit < 1) {
        console.warn('Get comments failed: Invalid limit parameter', {
          userId,
          username,
          postId,
          limit: event.queryStringParameters.limit,
          timestamp: new Date().toISOString()
        });
        return {
          statusCode: 400,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': true,
          },
          body: JSON.stringify({ message: 'Invalid limit parameter. Must be a positive number.' }),
        };
      }
      limit = parsedLimit;
    }
    
    const nextToken = event.queryStringParameters?.nextToken;

    const commentsTableName = process.env.COMMENTS_TABLE;
    const usersTableName = process.env.USERS_TABLE;
    
    if (!commentsTableName || !usersTableName) {
      console.error('Get comments failed: Missing environment variables', {
        userId,
        username,
        postId,
        hasCommentsTable: !!commentsTableName,
        hasUsersTable: !!usersTableName,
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

    // Query comments using postId-index GSI, sorted by createdAt ascending
    const queryParams = {
      TableName: commentsTableName,
      IndexName: 'postId-index',
      KeyConditionExpression: 'postId = :postId',
      ExpressionAttributeValues: {
        ':postId': postId,
      },
      ScanIndexForward: true, // Ascending order (oldest first)
      Limit: Math.min(limit, 50), // Cap at 50
    };

    // Add pagination token if provided
    if (nextToken) {
      try {
        queryParams.ExclusiveStartKey = JSON.parse(Buffer.from(nextToken, 'base64').toString());
      } catch (tokenError) {
        console.warn('Get comments failed: Invalid pagination token', {
          userId,
          username,
          postId,
          error: tokenError.message,
          timestamp: new Date().toISOString()
        });
        return {
          statusCode: 400,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': true,
          },
          body: JSON.stringify({ message: 'Invalid pagination token' }),
        };
      }
    }

    const queryCommand = new QueryCommand(queryParams);
    let result;
    
    try {
      result = await ddbDocClient.send(queryCommand);
    } catch (dbError) {
      console.error('Get comments failed: Database error while querying comments', {
        userId,
        username,
        postId,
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
        body: JSON.stringify({ message: 'Failed to retrieve comments. Please try again.' }),
      };
    }

    const comments = result.Items || [];

    // Enrich comments with user data
    if (comments.length > 0) {
      // Get unique user IDs
      const userIds = [...new Set(comments.map(comment => comment.userId))];

      // Batch get user data
      const batchGetCommand = new BatchGetCommand({
        RequestItems: {
          [usersTableName]: {
            Keys: userIds.map(id => ({ id })),
          },
        },
      });

      let usersResult;
      try {
        usersResult = await ddbDocClient.send(batchGetCommand);
      } catch (userDbError) {
        console.error('Get comments failed: Database error while fetching user data', {
          userId,
          username,
          postId,
          userIds,
          error: userDbError.message,
          errorCode: userDbError.name,
          timestamp: new Date().toISOString()
        });
        // Continue without user enrichment rather than failing the entire request
        usersResult = { Responses: {} };
      }
      
      const users = usersResult.Responses?.[usersTableName] || [];

      // Create user lookup map
      const userMap = {};
      users.forEach(user => {
        userMap[user.id] = {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
        };
      });

      // Enrich comments with user data
      comments.forEach(comment => {
        comment.user = userMap[comment.userId] || {
          id: comment.userId,
          username: 'Unknown',
          displayName: 'Unknown User',
        };
      });
    }

    // Prepare response with pagination token
    const response = {
      comments,
      nextToken: result.LastEvaluatedKey 
        ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
        : null,
    };

    console.info('Comments retrieved successfully', {
      userId,
      username,
      postId,
      commentCount: comments.length,
      hasNextToken: !!response.nextToken,
      timestamp: new Date().toISOString()
    });

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify(response),
    };
  } catch (error) {
    console.error('Get comments failed: Unexpected error', {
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
