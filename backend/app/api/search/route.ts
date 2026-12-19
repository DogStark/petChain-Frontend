import { NextRequest, NextResponse } from 'next/server';

/**
 * @openapi
 * /api/search:
 *   get:
 *     tags:
 *       - Search
 *     summary: Search records
 *     description: Returns search results matching the provided query string.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         required: false
 *         description: Search query string
 *     responses:
 *       200:
 *         description: Search results returned successfully
 *       400:
 *         description: Invalid search parameters
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Search resource not found
 *       500:
 *         description: Internal server error
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') ?? '';

    if (query.length > 500) {
      return NextResponse.json(
        { error: 'Query parameter is too long' },
        { status: 400 }
      );
    }

    return NextResponse.json({ query, results: [] }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
