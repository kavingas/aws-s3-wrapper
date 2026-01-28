# AWS S3 Wrapper

An Adobe I/O Runtime action that provides a secure wrapper for accessing AWS S3 bucket objects via REST API.

## Overview

This application exposes a serverless API endpoint that fetches objects from an AWS S3 bucket without using the AWS SDK. It implements AWS Signature Version 4 authentication directly using the REST API, providing a lightweight and secure way to serve public assets from S3.

### Key Features

- **No AWS SDK Dependency**: Uses direct REST API calls with manual AWS Signature V4 implementation
- **Security First**: All requests are automatically restricted to the `pub/` directory in your S3 bucket
- **Path Traversal Protection**: Blocks attempts to access files outside the allowed directory
- **Environment-Based Configuration**: AWS credentials are securely managed through environment variables
- **Content Type Support**: Automatically handles JSON, binary, and text content types

## Endpoint

**Base URL**: https://development-287568-awss3wrapper-stage.dev.runtime.adobe.io/api/v1/web/aws-s3-wrapper/asset

### Usage Examples

```
# Fetch an image
GET https://development-287568-awss3wrapper-stage.dev.runtime.adobe.io/api/v1/web/aws-s3-wrapper/asset?path=images/panda.jpeg

# Fetch a JSON file
GET https://development-287568-awss3wrapper-stage.dev.runtime.adobe.io/api/v1/web/aws-s3-wrapper/asset?path=data/config.json

# Fetch a document
GET https://development-287568-awss3wrapper-stage.dev.runtime.adobe.io/api/v1/web/aws-s3-wrapper/asset?path=documents/report.pdf
```

**Note**: All paths are automatically prefixed with `pub/` for security. For example, requesting `path=images/logo.png` will fetch `pub/images/logo.png` from your S3 bucket.

## API Reference

### Request

**Method**: `GET`

**Query Parameters**:

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `path` | string | Yes | The relative path to the file in the S3 bucket (automatically prefixed with `pub/`) |

### Response

**Success Response** (200 OK):

```json
{
  "statusCode": 200,
  "headers": {
    "Content-Type": "application/json",
    "X-S3-Key": "pub/path/to/file.json"
  },
  "body": "<file content>"
}
```

**Error Responses**:

- `400 Bad Request`: Missing or invalid path parameter
- `403 Forbidden`: Path traversal attempt or unauthorized access
- `404 Not Found`: File does not exist in S3 bucket
- `500 Internal Server Error`: Server or AWS S3 error

## Setup

### Prerequisites

- Node.js (v14 or higher)
- Adobe I/O CLI: `npm install -g @adobe/aio-cli`
- AWS account with S3 bucket access
- Adobe I/O Runtime credentials

### Quick Start

1. **Clone the repository** (if applicable)

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables**:
   - Copy `.env.example` to `.env` (or create a new `.env` file)
   - Fill in your Adobe I/O Runtime credentials using `aio app use`
   - Add your AWS S3 credentials as shown in the [.env section](#env)

4. **Create a `pub/` directory in your S3 bucket**:
   - Upload your public assets to the `pub/` directory in your S3 bucket
   - Example structure:
     ```
     s3://your-bucket/
     └── pub/
         ├── images/
         │   └── logo.png
         ├── documents/
         │   └── guide.pdf
         └── data/
             └── config.json
     ```

5. **Deploy the application**:
   ```bash
   aio app deploy
   ```

6. **Test the endpoint**:
   ```bash
   curl "https://your-namespace.adobeioruntime.net/api/v1/web/aws-s3-wrapper/asset?path=images/logo.png"
   ```

## Local Dev

- `aio app run` to start your local Dev server
- App will run on `localhost:9080` by default

By default the UI will be served locally but actions will be deployed and served from Adobe I/O Runtime. To run your actions locally use the `aio app dev` option.

For more information on the difference between `aio app run` and `aio app dev`, see [here](https://developer.adobe.com/app-builder/docs/guides/development/#aio-app-dev-vs-aio-app-run)

## Test & Coverage

- Run `aio app test` to run unit tests for ui and actions
- Run `aio app test --e2e` to run e2e tests

## Implementation Details

### AWS S3 REST API

This application implements AWS Signature Version 4 signing manually without using the AWS SDK. The implementation includes:

1. **Canonical Request Creation**: Constructs a standardized representation of the HTTP request
2. **String to Sign Generation**: Creates the string that will be signed using AWS credentials
3. **Signature Calculation**: Uses HMAC-SHA256 to generate the authorization signature
4. **Authorization Header**: Constructs the proper AWS authorization header for S3 REST API calls

### Security Features

- **Automatic Path Prefixing**: All requested paths are automatically prefixed with `pub/` to restrict access to public content only
- **Path Traversal Protection**: Requests containing `../` or `..\` are blocked to prevent directory traversal attacks
- **URL Decoding**: Properly handles URL-encoded paths from query parameters
- **Environment Variable Security**: AWS credentials are never exposed in the request; they're securely stored in environment variables

### Content Handling

The wrapper automatically detects content types and handles:
- **JSON files**: Parsed and returned as JSON
- **Binary files**: Base64-encoded for safe transmission
- **Text files**: Returned as-is
- **Images/Media**: Properly served with correct Content-Type headers

## Deploy & Cleanup

- `aio app deploy` to build and deploy all actions on Runtime and static files to CDN
- `aio app undeploy` to undeploy the app

## Config

### `.env`

Configure your environment variables in the `.env` file. You can generate the Adobe I/O Runtime credentials using the command `aio app use`.

```bash
# This file must **not** be committed to source control

## Adobe I/O Runtime credentials
AIO_runtime_auth=your-runtime-auth-token
AIO_runtime_namespace=your-namespace
AIO_runtime_apihost=https://adobeioruntime.net

## Adobe I/O Console service account credentials (JWT) Api Key
SERVICE_API_KEY=

## AWS S3 Configuration (Required)
S3_BUCKET=your-bucket-name
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key
AWS_REGION=your-aws-region
```

#### AWS Configuration Details

| Variable | Description | Example |
|----------|-------------|---------|
| `S3_BUCKET` | The name of your S3 bucket | `dx-event-manager` |
| `AWS_ACCESS_KEY_ID` | AWS access key with S3 read permissions | `AKIA...` |
| `AWS_SECRET_ACCESS_KEY` | AWS secret access key | `Secret...` |
| `AWS_REGION` | AWS region where your bucket is located | `ap-southeast-2` or `us-east-1` |

**Security Note**: Ensure your AWS IAM user has minimal permissions - only `s3:GetObject` permission for the `pub/*` path in your bucket is required.

### AWS IAM Policy

For security best practices, create an IAM user with the following minimal policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowPublicS3Read",
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::your-bucket-name/pub/*"
    }
  ]
}
```

Replace `your-bucket-name` with your actual S3 bucket name. This policy:
- Grants read-only access (`s3:GetObject`)
- Restricts access to objects under the `pub/` prefix only
- Follows the principle of least privilege

### `app.config.yaml`

- Main configuration file that defines an application's implementation. 
- More information on this file, application configuration, and extension configuration 
  can be found [here](https://developer.adobe.com/app-builder/docs/guides/configuration/#appconfigyaml)

#### Action Dependencies

- You have two options to resolve your actions' dependencies:

  1. **Packaged action file**: Add your action's dependencies to the root
   `package.json` and install them using `npm install`. Then set the `function`
   field in `app.config.yaml` to point to the **entry file** of your action
   folder. We will use `webpack` to package your code and dependencies into a
   single minified js file. The action will then be deployed as a single file.
   Use this method if you want to reduce the size of your actions.

  2. **Zipped action folder**: In the folder containing the action code add a
     `package.json` with the action's dependencies. Then set the `function`
     field in `app.config.yaml` to point to the **folder** of that action. We will
     install the required dependencies within that directory and zip the folder
     before deploying it as a zipped action. Use this method if you want to keep
     your action's dependencies separated.

## Debugging in VS Code

While running your local server (`aio app dev`), both UI and actions can be debugged. To do so follow the instructions [here](https://developer.adobe.com/app-builder/docs/guides/development/#debugging)

## Typescript support for UI

To use typescript use `.tsx` extension for react components and add a `tsconfig.json` 
and make sure you have the below config added
```
 {
  "compilerOptions": {
      "jsx": "react"
    }
  } 
```
