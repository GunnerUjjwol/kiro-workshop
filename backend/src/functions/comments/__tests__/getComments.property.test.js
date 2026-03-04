/**
 * Property-Based Tests for getComments Lambda Function
 * Feature: post-comments
 * 
 * Tests the following correctness properties:
 * - Property 3: Comment Retrieval Completeness
 * - Property 4: Chronological Ordering
 * - Property 6: Pagination Preservation
 * - Property 16: Authentication Requirement
 */

const fc = require('fast-check');
const { mockClient } = require('aws-sdk-client-mock');
const { DynamoDBDocumentClient, QueryCommand, BatchGetCommand } = require('@aws-sdk/lib-dynamodb');

// Mock the DynamoDB client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import the handler (we need to mock withAuth middleware)
jest.mock('../../../common/middleware', () => ({
  withAuth: (handler) => handler, // Bypass auth for testing
}));

const { handler } = require('../getComments');

describe('getComments Property-Based Tests', () => {
  beforeEach(() => {
    ddbMock.reset();
    
    // Set required environment variables
    process.env.COMMENTS_TABLE = 'CommentsTable';
    process.env.USERS_TABLE = 'UsersTable';
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Feature: post-comments, Property 3: Comment Retrieval Completeness
   * 
   * For any post with N comments, retrieving the comment thread should return all N 
   * comments with complete data (comment ID, author, text, timestamp, like count).
   * 
   * Validates: Requirements 2.1, 6.1, 6.4
   */
  test('Property 3: Comment Retrieval Completeness - all N comments returned with complete data', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(), // postId
        fc.array(
          fc.record({
            id: fc.uuid(),
            userId: fc.uuid(),
            text: fc.string({ minLength: 1, maxLength: 500 }),
            createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2025-01-01') })
              .map(d => d.toISOString()),
            likesCount: fc.nat({ max: 1000 })
          }),
          { minLength: 1, maxLength: 20 }
        ),
        async (postId, commentData) => {
          // Reset mocks for each iteration
          ddbMock.reset();

          // Add postId to each comment
          const comments = commentData.map(c => ({ ...c, postId }));

          // Create user data for enrichment
          const uniqueUserIds = [...new Set(comments.map(c => c.userId))];
          const users = uniqueUserIds.map(userId => ({
            id: userId,
            username: `user_${userId.substring(0, 8)}`,
            displayName: `User ${userId.substring(0, 8)}`
          }));

          // Mock QueryCommand to return comments
          ddbMock.on(QueryCommand).resolves({
            Items: comments,
            LastEvaluatedKey: undefined
          });

          // Mock BatchGetCommand to return users
          ddbMock.on(BatchGetCommand).resolves({
            Responses: {
              UsersTable: users
            }
          });

          // Create event
          const event = {
            pathParameters: { postId },
            queryStringParameters: {},
            user: { id: 'current-user-id', username: 'currentuser' }
          };

          // Execute: Get comments
          const response = await handler(event);

          // Verify: Success response
          expect(response.statusCode).toBe(200);
          const body = JSON.parse(response.body);

          // Verify: All N comments returned
          expect(body.comments).toBeDefined();
          expect(body.comments.length).toBe(comments.length);

          // Verify: Each comment has complete data
          body.comments.forEach((returnedComment, index) => {
            expect(returnedComment.id).toBeDefined();
            expect(typeof returnedComment.id).toBe('string');
            expect(returnedComment.postId).toBe(postId);
            expect(returnedComment.userId).toBeDefined();
            expect(returnedComment.text).toBeDefined();
            expect(typeof returnedComment.text).toBe('string');
            expect(returnedComment.createdAt).toBeDefined();
            expect(returnedComment.likesCount).toBeDefined();
            expect(typeof returnedComment.likesCount).toBe('number');
            expect(returnedComment.likesCount).toBeGreaterThanOrEqual(0);

            // Verify: User data enrichment
            expect(returnedComment.user).toBeDefined();
            expect(returnedComment.user.id).toBe(returnedComment.userId);
            expect(returnedComment.user.username).toBeDefined();
            expect(returnedComment.user.displayName).toBeDefined();
          });

          // Verify: QueryCommand was called with correct parameters
          const queryCalls = ddbMock.commandCalls(QueryCommand);
          expect(queryCalls.length).toBe(1);
          expect(queryCalls[0].args[0].input).toMatchObject({
            TableName: 'CommentsTable',
            IndexName: 'postId-index',
            KeyConditionExpression: 'postId = :postId',
            ExpressionAttributeValues: {
              ':postId': postId
            },
            ScanIndexForward: true
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 4: Chronological Ordering
   * 
   * For any set of comments on a post, when retrieved, the comments should be ordered 
   * by creation timestamp in ascending order (oldest first).
   * 
   * Validates: Requirements 2.2, 6.2
   */
  test('Property 4: Chronological Ordering - comments ordered by timestamp ascending', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(), // postId
        fc.array(
          fc.record({
            id: fc.uuid(),
            userId: fc.uuid(),
            text: fc.string({ minLength: 1, maxLength: 500 }),
            createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2025-01-01') })
              .map(d => d.toISOString()),
            likesCount: fc.nat({ max: 1000 })
          }),
          { minLength: 2, maxLength: 20 } // At least 2 comments to verify ordering
        ),
        async (postId, commentData) => {
          // Reset mocks
          ddbMock.reset();

          // Add postId and sort by createdAt ascending (simulating DynamoDB GSI behavior)
          const comments = commentData
            .map(c => ({ ...c, postId }))
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

          // Create user data
          const uniqueUserIds = [...new Set(comments.map(c => c.userId))];
          const users = uniqueUserIds.map(userId => ({
            id: userId,
            username: `user_${userId.substring(0, 8)}`,
            displayName: `User ${userId.substring(0, 8)}`
          }));

          // Mock QueryCommand to return sorted comments
          ddbMock.on(QueryCommand).resolves({
            Items: comments,
            LastEvaluatedKey: undefined
          });

          // Mock BatchGetCommand
          ddbMock.on(BatchGetCommand).resolves({
            Responses: {
              UsersTable: users
            }
          });

          const event = {
            pathParameters: { postId },
            queryStringParameters: {},
            user: { id: 'current-user-id', username: 'currentuser' }
          };

          // Execute: Get comments
          const response = await handler(event);

          // Verify: Success response
          expect(response.statusCode).toBe(200);
          const body = JSON.parse(response.body);

          // Verify: Comments are in chronological order (ascending)
          const returnedComments = body.comments;
          for (let i = 1; i < returnedComments.length; i++) {
            const prevTimestamp = new Date(returnedComments[i - 1].createdAt);
            const currTimestamp = new Date(returnedComments[i].createdAt);
            
            // Current timestamp should be >= previous timestamp (ascending order)
            expect(currTimestamp.getTime()).toBeGreaterThanOrEqual(prevTimestamp.getTime());
          }

          // Verify: ScanIndexForward is true (ascending order)
          const queryCalls = ddbMock.commandCalls(QueryCommand);
          expect(queryCalls[0].args[0].input.ScanIndexForward).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 6: Pagination Preservation
   * 
   * For any comment thread, when loading additional comments via pagination, 
   * previously loaded comments and post data should remain unchanged in the UI state.
   * 
   * Note: This test verifies that pagination tokens work correctly and that 
   * subsequent pages don't duplicate or lose data.
   * 
   * Validates: Requirements 2.6
   */
  test('Property 6: Pagination Preservation - pagination does not lose or duplicate data', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(), // postId
        fc.array(
          fc.record({
            id: fc.uuid(),
            userId: fc.uuid(),
            text: fc.string({ minLength: 1, maxLength: 500 }),
            createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2025-01-01') })
              .map(d => d.toISOString()),
            likesCount: fc.nat({ max: 1000 })
          }),
          { minLength: 15, maxLength: 30 } // Enough comments to require pagination
        ),
        fc.integer({ min: 5, max: 10 }), // Page size
        async (postId, commentData, pageSize) => {
          // Reset mocks
          ddbMock.reset();

          // Add postId and sort by createdAt
          const allComments = commentData
            .map(c => ({ ...c, postId }))
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

          // Create user data
          const uniqueUserIds = [...new Set(allComments.map(c => c.userId))];
          const users = uniqueUserIds.map(userId => ({
            id: userId,
            username: `user_${userId.substring(0, 8)}`,
            displayName: `User ${userId.substring(0, 8)}`
          }));

          // Simulate pagination: split comments into pages
          const pages = [];
          for (let i = 0; i < allComments.length; i += pageSize) {
            pages.push(allComments.slice(i, i + pageSize));
          }

          let currentPage = 0;

          // Mock QueryCommand to return paginated results
          ddbMock.on(QueryCommand).callsFake((params) => {
            const page = pages[currentPage];
            const hasMorePages = currentPage < pages.length - 1;
            
            const result = {
              Items: page,
              LastEvaluatedKey: hasMorePages 
                ? { id: page[page.length - 1].id, postId, createdAt: page[page.length - 1].createdAt }
                : undefined
            };
            
            currentPage++;
            return Promise.resolve(result);
          });

          // Mock BatchGetCommand
          ddbMock.on(BatchGetCommand).resolves({
            Responses: {
              UsersTable: users
            }
          });

          // Execute: Fetch first page
          const event1 = {
            pathParameters: { postId },
            queryStringParameters: { limit: pageSize.toString() },
            user: { id: 'current-user-id', username: 'currentuser' }
          };

          const response1 = await handler(event1);
          expect(response1.statusCode).toBe(200);
          const body1 = JSON.parse(response1.body);

          // Verify: First page has correct number of comments
          expect(body1.comments.length).toBe(Math.min(pageSize, allComments.length));
          const firstPageComments = body1.comments;
          const firstPageIds = new Set(firstPageComments.map(c => c.id));

          // If there's a next token, fetch second page
          if (body1.nextToken) {
            const event2 = {
              pathParameters: { postId },
              queryStringParameters: { 
                limit: pageSize.toString(),
                nextToken: body1.nextToken
              },
              user: { id: 'current-user-id', username: 'currentuser' }
            };

            const response2 = await handler(event2);
            expect(response2.statusCode).toBe(200);
            const body2 = JSON.parse(response2.body);

            const secondPageComments = body2.comments;
            const secondPageIds = new Set(secondPageComments.map(c => c.id));

            // Verify: No duplicate comments between pages
            firstPageIds.forEach(id => {
              expect(secondPageIds.has(id)).toBe(false);
            });

            // Verify: Combined pages don't exceed total comments
            const totalFetched = firstPageComments.length + secondPageComments.length;
            expect(totalFetched).toBeLessThanOrEqual(allComments.length);

            // Verify: All comments have complete data
            [...firstPageComments, ...secondPageComments].forEach(comment => {
              expect(comment.id).toBeDefined();
              expect(comment.postId).toBe(postId);
              expect(comment.text).toBeDefined();
              expect(comment.createdAt).toBeDefined();
              expect(comment.likesCount).toBeDefined();
              expect(comment.user).toBeDefined();
            });
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 16: Authentication Requirement
   * 
   * For any comment operation (create, like, delete), the request must include a valid 
   * authentication token, otherwise the system should reject the request with a 401 
   * Unauthorized error.
   * 
   * Note: In this test, we verify the handler expects user context. The actual auth 
   * validation is done by the withAuth middleware which is tested separately.
   * 
   * Validates: Requirements 8.1, 8.2, 8.5, 8.6
   */
  test('Property 16: Authentication Requirement - handler requires user context', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(), // postId
        async (postId) => {
          // Execute: Event without user context (simulating missing auth)
          const event = {
            pathParameters: { postId },
            queryStringParameters: {},
            // No user property - simulating unauthenticated request
          };

          // Verify: Handler returns 500 error when user context is missing
          // The actual 401 is returned by withAuth middleware in production
          // In tests with middleware bypassed, the handler catches the error and returns 500
          const response = await handler(event);
          expect(response.statusCode).toBe(500);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('An unexpected error occurred. Please try again.');
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Edge Case: Missing postId parameter
   */
  test('Edge case: Missing postId returns 400', async () => {
    const event = {
      pathParameters: {},
      queryStringParameters: {},
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Missing post ID');
  });

  /**
   * Edge Case: Empty comment thread (0 comments)
   */
  test('Edge case: Empty comment thread returns empty array', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: 'post-123' },
      queryStringParameters: {},
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.comments).toEqual([]);
    expect(body.nextToken).toBeNull();
  });

  /**
   * Edge Case: Invalid pagination token
   */
  test('Edge case: Invalid pagination token returns 400', async () => {
    const event = {
      pathParameters: { postId: 'post-123' },
      queryStringParameters: {
        nextToken: 'invalid-token-not-base64'
      },
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Invalid pagination token');
  });

  /**
   * Edge Case: Limit parameter validation
   */
  test('Edge case: Limit parameter is capped at 50', async () => {
    const comments = Array.from({ length: 100 }, (_, i) => ({
      id: `comment-${i}`,
      postId: 'post-123',
      userId: 'user-123',
      text: `Comment ${i}`,
      createdAt: new Date(Date.now() + i * 1000).toISOString(),
      likesCount: 0
    }));

    ddbMock.on(QueryCommand).resolves({
      Items: comments.slice(0, 50), // DynamoDB respects the limit
      LastEvaluatedKey: { id: 'comment-49', postId: 'post-123', createdAt: comments[49].createdAt }
    });

    ddbMock.on(BatchGetCommand).resolves({
      Responses: {
        UsersTable: [{
          id: 'user-123',
          username: 'testuser',
          displayName: 'Test User'
        }]
      }
    });

    const event = {
      pathParameters: { postId: 'post-123' },
      queryStringParameters: {
        limit: '1000' // Request more than max
      },
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    
    // Verify: QueryCommand was called with limit capped at 50
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls[0].args[0].input.Limit).toBe(50);
  });

  /**
   * Edge Case: User enrichment with missing user data
   */
  test('Edge case: Missing user data shows Unknown User', async () => {
    const comments = [{
      id: 'comment-1',
      postId: 'post-123',
      userId: 'missing-user-id',
      text: 'Comment from deleted user',
      createdAt: new Date().toISOString(),
      likesCount: 5
    }];

    ddbMock.on(QueryCommand).resolves({
      Items: comments,
      LastEvaluatedKey: undefined
    });

    // BatchGetCommand returns empty array (user not found)
    ddbMock.on(BatchGetCommand).resolves({
      Responses: {
        UsersTable: []
      }
    });

    const event = {
      pathParameters: { postId: 'post-123' },
      queryStringParameters: {},
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    
    // Verify: Comment has fallback user data
    expect(body.comments[0].user).toEqual({
      id: 'missing-user-id',
      username: 'Unknown',
      displayName: 'Unknown User'
    });
  });

  /**
   * Edge Case: Default limit when not specified
   */
  test('Edge case: Default limit is 10 when not specified', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: 'post-123' },
      queryStringParameters: {}, // No limit specified
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    
    // Verify: QueryCommand was called with default limit of 10
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls[0].args[0].input.Limit).toBe(10);
  });
});
