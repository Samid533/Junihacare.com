/**
 * Object Storage Abstraction (Cloudinary / S3-compatible).
 * Ensures image binaries are never stored in relational databases.
 */

export interface MediaPresignRequest {
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  folder?:
    | 'products'
    | 'categories'
    | 'brands'
    | 'skin-types'
    | 'skin-concerns'
    | 'banners'
    | 'branding'
    | 'pages';
}

export interface MediaPresignResponse {
  provider: 'cloudinary' | 's3' | 'local-preview';
  objectKey: string;
  publicUrl: string;
  uploadInstructions: string;
}

export interface IMediaStorageAdapter {
  createUploadDescriptor(req: MediaPresignRequest): MediaPresignResponse;
}

export class ObjectStorageAdapter implements IMediaStorageAdapter {
  createUploadDescriptor(req: MediaPresignRequest): MediaPresignResponse {
    const providerEnv = process.env.MEDIA_STORAGE_PROVIDER?.toLowerCase();
    const safeName = `${Date.now()}-${req.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const folder =
      req.folder === 'categories'
        ? 'categories'
        : req.folder === 'brands'
        ? 'brands'
        : req.folder === 'skin-types'
        ? 'skin-types'
        : req.folder === 'skin-concerns'
        ? 'skin-concerns'
        : req.folder === 'banners'
        ? 'banners'
        : req.folder === 'branding'
        ? 'branding'
        : req.folder === 'pages'
        ? 'pages'
        : 'products';
    const objectKey = `juniha-care/${folder}/${safeName}`;

    if (providerEnv === 'cloudinary' && process.env.CLOUDINARY_CLOUD_NAME) {
      return {
        provider: 'cloudinary',
        objectKey,
        publicUrl: `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${objectKey}`,
        uploadInstructions: 'Configured for Cloudinary direct unsigned/signed upload.',
      };
    }

    if (providerEnv === 's3' && process.env.S3_BUCKET_NAME) {
      const region = process.env.S3_REGION || 'ap-southeast-1';
      return {
        provider: 's3',
        objectKey,
        publicUrl: `https://${process.env.S3_BUCKET_NAME}.s3.${region}.amazonaws.com/${objectKey}`,
        uploadInstructions: 'Configured for S3-compatible presigned PUT upload.',
      };
    }

    return {
      provider: 'local-preview',
      objectKey,
      publicUrl: `/src/assets/images/product_rose_serum_1796322591617.jpg`,
      uploadInstructions:
        'Configure MEDIA_STORAGE_PROVIDER (cloudinary or s3) in environment secrets to enable live CDN uploads.',
    };
  }
}

export const mediaStorageAdapter: IMediaStorageAdapter = new ObjectStorageAdapter();
