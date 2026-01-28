/*
* <license header>
*/

/**
 * AWS S3 Bucket Wrapper Action
 * 
 * This action fetches objects from an AWS S3 bucket using the S3 REST API
 * without using the AWS SDK. It uses AWS Signature Version 4 for authentication.
 * 
 * Environment variables (configured in .env file):
 *   - AWS_ACCESS_KEY_ID: AWS access key
 *   - AWS_SECRET_ACCESS_KEY: AWS secret access key
 *   - AWS_REGION: AWS region (e.g., us-east-1 or ap-southeast-2)
 *   - S3_BUCKET: S3 bucket name
 * 
 * Request parameters (passed via URL query string):
 *   - path: The relative path to the file (automatically prefixed with "pub/")
 * 
 * Security:
 *   - All paths are automatically prefixed with "pub/" for safety
 *   - Only content under the "pub/" directory in S3 is accessible
 *   - Path traversal attempts (../) are blocked
 * 
 * Example usage:
 *   GET https://action-url?path=images/logo.png       -> Fetches pub/images/logo.png
 *   GET https://action-url?path=documents/report.pdf  -> Fetches pub/documents/report.pdf
 */

const fetch = require('node-fetch')
const crypto = require('crypto')
const { Core } = require('@adobe/aio-sdk')
const { errorResponse, stringParameters, checkMissingRequestInputs } = require('../utils')

/**
 * Create AWS Signature Version 4 signature
 */
function createSignature(method, host, path, queryString, headers, payload, awsAccessKey, awsSecretKey, region, service, timestamp) {
  const dateStamp = timestamp.substring(0, 8)
  
  // Task 1: Create canonical request
  const canonicalUri = path
  const canonicalQueryString = queryString
  const signedHeaders = Object.keys(headers).sort().join(';')
  
  let canonicalHeaders = ''
  Object.keys(headers).sort().forEach(key => {
    canonicalHeaders += `${key}:${headers[key]}\n`
  })
  
  const payloadHash = crypto.createHash('sha256').update(payload).digest('hex')
  const canonicalRequest = `${method}\n${canonicalUri}\n${canonicalQueryString}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`
  
  // Task 2: Create string to sign
  const algorithm = 'AWS4-HMAC-SHA256'
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const canonicalRequestHash = crypto.createHash('sha256').update(canonicalRequest).digest('hex')
  const stringToSign = `${algorithm}\n${timestamp}\n${credentialScope}\n${canonicalRequestHash}`
  
  // Task 3: Calculate signature
  const kDate = crypto.createHmac('sha256', `AWS4${awsSecretKey}`).update(dateStamp).digest()
  const kRegion = crypto.createHmac('sha256', kDate).update(region).digest()
  const kService = crypto.createHmac('sha256', kRegion).update(service).digest()
  const kSigning = crypto.createHmac('sha256', kService).update('aws4_request').digest()
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex')
  
  // Task 4: Create authorization header
  const authorizationHeader = `${algorithm} Credential=${awsAccessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  
  return authorizationHeader
}

/**
 * Fetch object from S3 using REST API
 */
async function fetchS3Object(bucket, key, awsAccessKey, awsSecretKey, region) {
  const service = 's3'
  const host = `${bucket}.s3.${region}.amazonaws.com`
  const endpoint = `https://${host}/${encodeURIComponent(key).replace(/%2F/g, '/')}`
  
  // Create timestamp
  const now = new Date()
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = now.toISOString().substring(0, 10).replace(/-/g, '')
  
  // Create headers
  const headers = {
    'host': host,
    'x-amz-content-sha256': crypto.createHash('sha256').update('').digest('hex'),
    'x-amz-date': timestamp
  }
  
  // Create signature
  const authorization = createSignature(
    'GET',
    host,
    `/${encodeURIComponent(key).replace(/%2F/g, '/')}`,
    '',
    headers,
    '',
    awsAccessKey,
    awsSecretKey,
    region,
    service,
    timestamp
  )
  
  headers['authorization'] = authorization
  
  // Make request
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: headers
  })
  
  return response
}

// main function that will be executed by Adobe I/O Runtime
async function main (params) {
  // create a Logger
  const logger = Core.Logger('main', { level: params.LOG_LEVEL || 'info' })

  try {
    logger.info('AWS S3 Wrapper - Fetching object from S3')

    // log parameters, only if params.LOG_LEVEL === 'debug'
    logger.debug(stringParameters(params))

    // check for missing request input parameters
    const requiredParams = ['path']
    
    const errorMessage = checkMissingRequestInputs(params, requiredParams)
    if (errorMessage) {
      return errorResponse(400, errorMessage, logger)
    }

    // Decode path parameter from URL query string
    let requestedPath = params.path
    try {
      // Decode URL-encoded path (e.g., folder%2Ffile.json -> folder/file.json)
      requestedPath = decodeURIComponent(params.path)
    } catch (e) {
      // If decoding fails, use the original path
      logger.debug(`Path decoding failed, using original: ${e.message}`)
    }
    
    // Remove leading slash if present
    if (requestedPath.startsWith('/')) {
      requestedPath = requestedPath.substring(1)
    }
    
    // Security: Prevent path traversal attacks
    if (requestedPath.includes('../') || requestedPath.includes('..\\')) {
      logger.warn(`Path traversal attempt detected: ${requestedPath}`)
      return errorResponse(403, 'Access denied. Path traversal is not allowed.', logger)
    }
    
    // Automatically prepend 'pub/' to restrict access to public content only
    const s3Key = `pub/${requestedPath}`
    
    // Fetch S3 credentials from environment variables
    // In Adobe I/O Runtime, .env variables are passed through params
    // Also check process.env as fallback
    const AWS_ACCESS_KEY_ID = params.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID
    const AWS_SECRET_ACCESS_KEY = params.AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY
    const AWS_REGION = params.AWS_REGION || process.env.AWS_REGION
    const S3_BUCKET = params.S3_BUCKET || process.env.S3_BUCKET
    
    // Validate that all required credentials are present
    const missingCreds = []
    if (!AWS_ACCESS_KEY_ID) missingCreds.push('AWS_ACCESS_KEY_ID')
    if (!AWS_SECRET_ACCESS_KEY) missingCreds.push('AWS_SECRET_ACCESS_KEY')
    if (!AWS_REGION) missingCreds.push('AWS_REGION')
    if (!S3_BUCKET) missingCreds.push('S3_BUCKET')
    
    if (missingCreds.length > 0) {
      return errorResponse(400, `Missing required environment variables: ${missingCreds.join(', ')}`, logger)
    }
    
    logger.info(`Fetching S3 object: ${s3Key} from bucket: ${S3_BUCKET}`)

    // Fetch object from S3
    const res = await fetchS3Object(
      S3_BUCKET,
      s3Key,
      AWS_ACCESS_KEY_ID,
      AWS_SECRET_ACCESS_KEY,
      AWS_REGION
    )
    
    if (!res.ok) {
      const errorText = await res.text()
      
      // Parse S3 XML error response to get the error code
      let errorCode = null
      try {
        const codeMatch = errorText.match(/<Code>([^<]+)<\/Code>/)
        if (codeMatch) {
          errorCode = codeMatch[1]
        }
      } catch (e) {
        logger.debug(`Failed to parse S3 error XML: ${e.message}`)
      }
      
      // Handle actual 404 status
      if (res.status === 404) {
        logger.warn(`Asset not found in S3: ${s3Key}`)
        return errorResponse(404, `Asset not found: ${s3Key}`, logger)
      }
      
      // Map S3 error codes to appropriate HTTP status codes
      // NoSuchKey = file doesn't exist (should be 404)
      // NoSuchBucket = bucket doesn't exist (should be 404)
      if (errorCode === 'NoSuchKey' || errorCode === 'NoSuchBucket') {
        logger.warn(`Asset not found in S3: ${s3Key} (Error: ${errorCode})`)
        return errorResponse(404, `Asset not found: ${s3Key}`, logger)
      }
      
      // Special case: AccessDenied with s3:ListBucket in message
      // When you don't have s3:ListBucket permission, S3 returns AccessDenied for missing files
      // This is AWS's security measure to prevent information leakage
      // If the error mentions s3:ListBucket, it's likely a missing file, not a permission issue
      if (errorCode === 'AccessDenied' && errorText.includes('s3:ListBucket')) {
        logger.warn(`Asset not found in S3: ${s3Key} (AccessDenied with ListBucket - file likely doesn't exist)`)
        return errorResponse(404, `Asset not found: ${s3Key}`, logger)
      }
      
      // Handle other errors (actual AccessDenied, etc.)
      logger.error(`S3 request failed with status ${res.status}, error code: ${errorCode || 'unknown'}`)
      return errorResponse(res.status, `Failed to fetch S3 object: ${errorCode || 'Access error'}`, logger)
    }
    
    // Get content type from response
    const contentType = res.headers.get('content-type')
    
    // Check if content is JSON
    let content
    if (contentType && contentType.includes('application/json')) {
      content = await res.json()
    } else {
      // For binary or text content, return as buffer/text
      content = await res.buffer()
      // Convert buffer to base64 for binary data
      content = content.toString('base64')
    }
    
    const response = {
      statusCode: 200,
      headers: {
        'Content-Type': contentType || 'application/octet-stream',
        'X-S3-Key': s3Key
      },
      body: content
    }

    logger.info(`${response.statusCode}: Successfully fetched S3 object`)
    return response
  } catch (error) {
    // log any server errors
    logger.error(error)
    // return with 500
    return errorResponse(500, `Server error: ${error.message}`, logger)
  }
}

exports.main = main
