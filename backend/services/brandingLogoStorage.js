const fs = require('node:fs');
const path = require('node:path');
const { resolveAllowedDirectory } = require('./storageLocationBrowser');

const DEFAULT_LOGO_DIRECTORY = path.resolve(__dirname, '..', 'uploads', 'branding');
const DEFAULT_SETTINGS_FILE = path.resolve(__dirname, '..', 'settings', 'branding-logo-storage.json');
const COMPANY_PAGE_HERO_TYPES = ['aboutHero', 'pricingHero', 'careersHero', 'contactHero'];

function createStatusError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeLogoFilename(value) {
  if (typeof value !== 'string' || !value || value === '.' || value === '..' || /[\\/\0-\x1f\x7f]/.test(value)) {
    throw new TypeError('Invalid branding logo filename.');
  }
  return value;
}

function getLogoFilename(assetUrl) {
  if (typeof assetUrl !== 'string') return null;
  const normalizedUrl = assetUrl.replace(/\\/g, '/').split(/[?#]/, 1)[0];
  const match = normalizedUrl.match(/^\/?(?:api\/files\/|uploads\/)?branding\/([^/]+)$/);
  if (!match) return null;
  try {
    return normalizeLogoFilename(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

function getBrandingAssetType(filename) {
  if (typeof filename !== 'string') return null;
  const imageExtension = '(?:png|jpe?g|gif|webp|svg|ico|bmp|tiff?|avif|apng|heic|heif|jfif)';
  const match = filename.match(new RegExp(`^(logo|favicon)(?:[a-z0-9_-]+)?\\.${imageExtension}$`, 'i'));
  if (match) return match[1].toLowerCase();

  const heroMatch = filename.match(new RegExp(`^(${COMPANY_PAGE_HERO_TYPES.join('|')})(?:[-_][a-z0-9_-]+)?\\.${imageExtension}$`, 'i'));
  return COMPANY_PAGE_HERO_TYPES.find((type) => type.toLowerCase() === heroMatch?.[1].toLowerCase()) || null;
}

function getAvailableBrandingFilename(directoryPath, originalFilename, knownDirectories = [directoryPath]) {
  const filename = path.basename(String(originalFilename || '').replace(/\\/g, '/'));
  normalizeLogoFilename(filename);
  const { name, ext } = path.parse(filename);
  const directories = [...new Set([directoryPath, ...knownDirectories].filter(Boolean))];
  const isOccupied = (candidate) => directories.some((directory) => {
    try {
      fs.lstatSync(path.join(directory, candidate));
      return true;
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
      throw error;
    }
  });
  let candidate = filename;
  let suffix = 1;
  while (isOccupied(candidate)) {
    candidate = `${name}${suffix}${ext}`;
    suffix += 1;
  }
  return candidate;
}

function isInsideDirectory(parentDirectory, candidateDirectory) {
  const relativePath = path.relative(parentDirectory, candidateDirectory);
  return relativePath === '' ||
    (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath));
}

function createBrandingLogoStorage({
  settingsFile = DEFAULT_SETTINGS_FILE,
  defaultDirectory = DEFAULT_LOGO_DIRECTORY,
} = {}) {
  const readSettings = () => {
    let stored;
    try {
      stored = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') {
        return { directoryPath: null, logoDirectories: {}, companyPageHeroTypes: {}, knownDirectories: [] };
      }
      throw error;
    }

    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      throw new Error('Stored branding logo storage settings are invalid.');
    }
    if (
      stored.directoryPath !== undefined &&
      stored.directoryPath !== null &&
      (typeof stored.directoryPath !== 'string' || !path.isAbsolute(stored.directoryPath))
    ) {
      throw new Error('Stored branding logo folder path is invalid.');
    }
    const logoDirectories = stored.logoDirectories || {};
    if (!logoDirectories || typeof logoDirectories !== 'object' || Array.isArray(logoDirectories)) {
      throw new Error('Stored branding logo locations are invalid.');
    }
    Object.entries(logoDirectories).forEach(([filename, directoryPath]) => {
      normalizeLogoFilename(filename);
      if (typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath)) {
        throw new Error(`Stored branding logo location for ${filename} is invalid.`);
      }
    });
    const companyPageHeroTypes = stored.companyPageHeroTypes || {};
    if (!companyPageHeroTypes || typeof companyPageHeroTypes !== 'object' || Array.isArray(companyPageHeroTypes)) {
      throw new Error('Stored company page hero asset types are invalid.');
    }
    Object.entries(companyPageHeroTypes).forEach(([filename, assetType]) => {
      normalizeLogoFilename(filename);
      if (!COMPANY_PAGE_HERO_TYPES.includes(assetType)) {
        throw new Error(`Stored branding asset type for ${filename} is invalid.`);
      }
    });
    const knownDirectories = stored.knownDirectories === undefined ? [] : stored.knownDirectories;
    if (
      !Array.isArray(knownDirectories) ||
      knownDirectories.some((directoryPath) => typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath))
    ) {
      throw new Error('Stored branding asset folders are invalid.');
    }
    return {
      directoryPath: stored.directoryPath || null,
      logoDirectories,
      companyPageHeroTypes,
      knownDirectories: [...new Set(knownDirectories)],
    };
  };

  const writeSettings = (settings) => {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    const temporaryFile = `${settingsFile}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(temporaryFile, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(temporaryFile, settingsFile);
    } catch (error) {
      try {
        fs.unlinkSync(temporaryFile);
      } catch (cleanupError) {
        if (cleanupError.code !== 'ENOENT') throw cleanupError;
      }
      throw error;
    }
  };

  const getUploadDirectory = () => readSettings().directoryPath || defaultDirectory;

  const getLogoDirectory = (filename) => readSettings().logoDirectories[normalizeLogoFilename(filename)] || defaultDirectory;

  const getKnownDirectories = () => {
    const settings = readSettings();
    return [...new Set([
      defaultDirectory,
      settings.directoryPath,
      ...settings.knownDirectories,
      ...Object.values(settings.logoDirectories),
    ].filter(Boolean))];
  };

  const isSameDirectory = (leftPath, rightPath) => {
    try {
      return fs.realpathSync(leftPath) === fs.realpathSync(rightPath);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
      return path.resolve(leftPath) === path.resolve(rightPath);
    }
  };

  const getBrandingAssetDetails = (assetUrl) => {
    const filename = getLogoFilename(assetUrl);
    if (!filename) return null;
    const settings = readSettings();
    const sourceDirectory = settings.logoDirectories[filename] || defaultDirectory;
    const destinationDirectory = settings.directoryPath || defaultDirectory;
    let exists = false;
    try {
      const stats = fs.lstatSync(path.join(sourceDirectory, filename));
      exists = stats.isFile() && !stats.isSymbolicLink();
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    }
    return {
      filename,
      sourceDirectory,
      destinationDirectory,
      exists,
      needsMigration: exists && !isSameDirectory(sourceDirectory, destinationDirectory),
    };
  };

  const getLogoDetails = (assetUrl) => getBrandingAssetDetails(assetUrl);
  const getFaviconDetails = (assetUrl) => getBrandingAssetDetails(assetUrl);

  const validateBrandingFile = (assetType, filename) => {
    normalizeLogoFilename(filename);
    const storedAssetType = readSettings().companyPageHeroTypes[filename];
    if (
      !['logo', 'favicon', ...COMPANY_PAGE_HERO_TYPES].includes(assetType) ||
      (getBrandingAssetType(filename) !== assetType && storedAssetType !== assetType)
    ) {
      throw createStatusError('Choose a valid branding image file.', 400);
    }
  };

  const getRegularFileStats = (filePath, action) => {
    let stats;
    try {
      stats = fs.lstatSync(filePath);
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
        throw createStatusError(`The branding file could not be found for ${action}.`, 409);
      }
      throw error;
    }
    if (!stats.isFile() || stats.isSymbolicLink()) {
      throw createStatusError(`Only regular branding image files can be ${action}.`, 409);
    }
    return stats;
  };

  const getActiveBrandingDetails = (filename, brandingConfig) => Object.values(brandingConfig || {})
    .map(getBrandingAssetDetails)
    .find((details) => details?.exists && details.filename === filename) || null;

  const isActiveBrandingFile = (_assetType, filename, directoryPath, brandingConfig) => {
    const activeDetails = getActiveBrandingDetails(filename, brandingConfig);
    return Boolean(
      activeDetails &&
      isSameDirectory(activeDetails.sourceDirectory, directoryPath)
    );
  };

  const listBrandingFiles = (brandingConfig, allowedRoots) => {
    const settings = readSettings();
    const destinationDirectory = settings.directoryPath || defaultDirectory;
    const files = [];
    const visitedDirectories = new Set();
    for (const directoryPath of getKnownDirectories()) {
      let canonicalDirectory;
      try {
        const stats = fs.lstatSync(directoryPath);
        if (stats.isSymbolicLink() || !stats.isDirectory()) continue;
        canonicalDirectory = fs.realpathSync(directoryPath);
      } catch (error) {
        if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) continue;
        throw error;
      }
      if (visitedDirectories.has(canonicalDirectory)) continue;
      visitedDirectories.add(canonicalDirectory);
      if (!allowedRoots.some((rootPath) => isInsideDirectory(rootPath, canonicalDirectory))) continue;

      for (const entry of fs.readdirSync(canonicalDirectory, { withFileTypes: true })) {
        const assetType = settings.companyPageHeroTypes[entry.name] || getBrandingAssetType(entry.name);
        if (!assetType) continue;
        const filePath = path.join(canonicalDirectory, entry.name);
        let stats;
        try {
          stats = fs.lstatSync(filePath);
        } catch (error) {
          if (['ENOENT', 'ENOTDIR'].includes(error.code)) continue;
          throw error;
        }
        if (!stats.isFile() || stats.isSymbolicLink()) continue;

        files.push({
          assetType,
          filename: entry.name,
          sourceDirectory: canonicalDirectory,
          active: isActiveBrandingFile(assetType, entry.name, canonicalDirectory, brandingConfig),
          needsMigration: !isSameDirectory(canonicalDirectory, destinationDirectory),
        });
      }
    }
    return files.sort((left, right) =>
      left.assetType.localeCompare(right.assetType) ||
      Number(right.active) - Number(left.active) ||
      left.filename.localeCompare(right.filename) ||
      left.sourceDirectory.localeCompare(right.sourceDirectory)
    );
  };

  const migrateBrandingFile = (assetType, filename, sourceDirectory, allowedRoots, brandingConfig = {}) => {
    validateBrandingFile(assetType, filename);
    let canonicalSource;
    let canonicalDestination;
    try {
      canonicalSource = resolveAllowedDirectory(sourceDirectory, allowedRoots);
      canonicalDestination = resolveAllowedDirectory(getUploadDirectory(), allowedRoots);
    } catch (error) {
      error.statusCode = 409;
      throw error;
    }

    const sourcePath = path.join(canonicalSource, filename);
    const destinationPath = path.join(canonicalDestination, filename);
    getRegularFileStats(sourcePath, 'migrated');
    if (canonicalSource === canonicalDestination) {
      return {
        migrated: false,
        file: { assetType, filename, sourceDirectory: canonicalSource },
        cleanupWarning: '',
      };
    }
    fs.accessSync(canonicalDestination, fs.constants.W_OK);

    let copied = false;
    try {
      try {
        fs.copyFileSync(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
        copied = true;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const destinationStats = fs.lstatSync(destinationPath);
        if (!destinationStats.isFile() || destinationStats.isSymbolicLink()) {
          throw createStatusError(
            `A non-regular file named "${filename}" already exists in the selected folder.`,
            409
          );
        }
        const sourceContents = fs.readFileSync(sourcePath);
        const destinationContents = fs.readFileSync(destinationPath);
        if (!sourceContents.equals(destinationContents)) {
          throw createStatusError(
            `A different file named "${filename}" already exists in the selected folder.`,
            409
          );
        }
      }

      const settings = readSettings();
      const activeDetails = getActiveBrandingDetails(filename, brandingConfig);
      const mappedDirectory = settings.logoDirectories[filename] || defaultDirectory;
      const mappingPointsToSource = isSameDirectory(mappedDirectory, canonicalSource);
      const activeIsInAnotherDirectory = activeDetails &&
        !isSameDirectory(activeDetails.sourceDirectory, canonicalSource);
      const logoDirectories = { ...settings.logoDirectories };
      if (isActiveBrandingFile(assetType, filename, canonicalSource, brandingConfig) ||
        (mappingPointsToSource && !activeIsInAnotherDirectory)) {
        logoDirectories[filename] = canonicalDestination;
      }
      writeSettings({
        ...settings,
        logoDirectories,
        knownDirectories: [...new Set([...settings.knownDirectories, canonicalSource, canonicalDestination])],
      });
    } catch (error) {
      if (copied) {
        try {
          fs.unlinkSync(destinationPath);
        } catch (cleanupError) {
          if (cleanupError.code !== 'ENOENT') throw cleanupError;
        }
      }
      throw error;
    }

    let cleanupWarning = '';
    try {
      fs.unlinkSync(sourcePath);
    } catch (error) {
      cleanupWarning = `The original ${assetType} file could not be removed after migration: ${error.message}`;
    }
    return {
      migrated: true,
      file: { assetType, filename, sourceDirectory: canonicalDestination },
      cleanupWarning,
    };
  };

  const migrateBrandingAsset = (assetUrl, allowedRoots, assetLabel, brandingConfig) => {
    const details = getBrandingAssetDetails(assetUrl);
    const label = assetLabel || 'branding asset';
    if (!details) throw createStatusError(`No active ${label} is configured.`, 400);
    if (!details.exists) throw createStatusError(`The current ${label} file could not be found: ${details.filename}`, 409);
    const assetType = getBrandingAssetType(details.filename);
    if (!assetType) throw createStatusError(`The current ${label} filename is not supported for migration.`, 409);
    const migration = migrateBrandingFile(
      assetType,
      details.filename,
      details.sourceDirectory,
      allowedRoots,
      brandingConfig || { [assetType]: assetUrl }
    );
    return { ...migration, details: getBrandingAssetDetails(assetUrl) };
  };

  const deleteBrandingFile = (assetType, filename, sourceDirectory, allowedRoots, brandingConfig = {}) => {
    validateBrandingFile(assetType, filename);
    let canonicalSource;
    try {
      canonicalSource = resolveAllowedDirectory(sourceDirectory, allowedRoots);
    } catch (error) {
      error.statusCode = 409;
      throw error;
    }
    if (isActiveBrandingFile(assetType, filename, canonicalSource, brandingConfig)) {
      throw createStatusError('The active branding file cannot be deleted.', 409);
    }
    const filePath = path.join(canonicalSource, filename);
    getRegularFileStats(filePath, 'deleted');
    fs.unlinkSync(filePath);

    const settings = readSettings();
    const activeFilenames = Object.values(brandingConfig || {})
      .map(getLogoFilename)
      .filter(Boolean);
    const mappedDirectory = settings.logoDirectories[filename];
    if (
      mappedDirectory &&
      path.resolve(mappedDirectory) === canonicalSource &&
      !activeFilenames.includes(filename)
    ) {
      const logoDirectories = { ...settings.logoDirectories };
      const companyPageHeroTypes = { ...settings.companyPageHeroTypes };
      delete logoDirectories[filename];
      delete companyPageHeroTypes[filename];
      writeSettings({ ...settings, logoDirectories, companyPageHeroTypes });
    }
    return { deleted: true, assetType, filename, sourceDirectory: canonicalSource };
  };

  const removeBrandingAssetFile = (assetUrl, allowedRoots) => {
    const details = getBrandingAssetDetails(assetUrl);
    if (!details) return { removed: false, filename: null };

    let canonicalSource = details.sourceDirectory;
    if (details.exists) {
      try {
        canonicalSource = resolveAllowedDirectory(details.sourceDirectory, allowedRoots);
      } catch (error) {
        error.statusCode = 409;
        throw error;
      }
      const filePath = path.join(canonicalSource, details.filename);
      const stats = fs.lstatSync(filePath);
      if (!stats.isFile() || stats.isSymbolicLink()) {
        throw createStatusError('Only a regular profile icon file can be removed.', 409);
      }
      fs.unlinkSync(filePath);
    }

    const settings = readSettings();
    const mappedDirectory = settings.logoDirectories[details.filename];
    if (mappedDirectory && isSameDirectory(mappedDirectory, canonicalSource)) {
      const logoDirectories = { ...settings.logoDirectories };
      const companyPageHeroTypes = { ...settings.companyPageHeroTypes };
      delete logoDirectories[details.filename];
      delete companyPageHeroTypes[details.filename];
      writeSettings({ ...settings, logoDirectories, companyPageHeroTypes });
    }
    return { removed: details.exists, filename: details.filename };
  };

  const service = {
    getDefaultDirectory: () => defaultDirectory,
    getConfiguredDirectory: () => readSettings().directoryPath || '',
    getUploadDirectory,
    getAvailableBrandingFilename(directoryPath, originalFilename) {
      return getAvailableBrandingFilename(directoryPath, originalFilename, getKnownDirectories());
    },
    getKnownDirectories,
    getLogoDirectory,
    getLogoDetails,
    getFaviconDetails,
    listBrandingFiles,
    migrateBrandingFile,
    deleteBrandingFile,
    removeBrandingAssetFile,
    getLogoFilePath(assetUrl) {
      const filename = getLogoFilename(assetUrl);
      return filename ? path.join(getLogoDirectory(filename), filename) : null;
    },
    getBrandingAssetFilePath(assetUrl) {
      const filename = getLogoFilename(assetUrl);
      return filename ? path.join(getLogoDirectory(filename), filename) : null;
    },
    getAssetDirectory(requestedPath, activeBrandingConfig) {
      const requestedFilename = getLogoFilename(`/branding/${requestedPath}`);
      const activeAssetUrls = typeof activeBrandingConfig === 'string'
        ? [activeBrandingConfig]
        : [
          activeBrandingConfig?.logo,
          activeBrandingConfig?.favicon,
          activeBrandingConfig?.watermarkLogo,
          activeBrandingConfig?.watermarkFavicon,
          activeBrandingConfig?.heroBanner,
          activeBrandingConfig?.customerBanner,
          activeBrandingConfig?.contributorBanner,
          activeBrandingConfig?.profileIconCustomer,
          activeBrandingConfig?.profileIconContributor,
          activeBrandingConfig?.profileIconAdmin,
          activeBrandingConfig?.aboutHero,
          activeBrandingConfig?.pricingHero,
          activeBrandingConfig?.careersHero,
          activeBrandingConfig?.contactHero,
        ];
      if (requestedFilename && activeAssetUrls.some((assetUrl) => getLogoFilename(assetUrl) === requestedFilename)) {
        return getLogoDirectory(requestedFilename);
      }
      return defaultDirectory;
    },
    saveDirectory(directoryPath, allowedRoots) {
      if (typeof directoryPath !== 'string' || !directoryPath.trim()) {
        throw createStatusError('Choose an existing folder for future branding asset uploads.', 400);
      }
      let canonicalPath;
      try {
        canonicalPath = resolveAllowedDirectory(directoryPath.trim(), allowedRoots);
        fs.accessSync(canonicalPath, fs.constants.W_OK);
      } catch (error) {
        error.statusCode = 400;
        throw error;
      }
      const settings = readSettings();
      writeSettings({
        ...settings,
        directoryPath: canonicalPath,
        knownDirectories: [...new Set([...settings.knownDirectories, canonicalPath])],
      });
      return canonicalPath;
    },
    recordBrandingAssetDirectory(filename, directoryPath, assetType) {
      const normalizedFilename = normalizeLogoFilename(filename);
      const canonicalDirectory = fs.realpathSync(directoryPath);
      const stats = fs.statSync(canonicalDirectory);
      if (!stats.isDirectory()) throw new TypeError('Branding asset storage must be a folder.');
      const settings = readSettings();
      const companyPageHeroTypes = { ...settings.companyPageHeroTypes };
      if (COMPANY_PAGE_HERO_TYPES.includes(assetType)) {
        companyPageHeroTypes[normalizedFilename] = assetType;
      }
      writeSettings({
        ...settings,
        logoDirectories: { ...settings.logoDirectories, [normalizedFilename]: canonicalDirectory },
        companyPageHeroTypes,
        knownDirectories: [...new Set([...settings.knownDirectories, canonicalDirectory])],
      });
    },
    recordLogoDirectory(filename, directoryPath) {
      return service.recordBrandingAssetDirectory(filename, directoryPath);
    },
    migrateBrandingAsset,
    migrateLogo(assetUrl, allowedRoots) {
      return migrateBrandingAsset(assetUrl, allowedRoots, 'website logo');
    },
  };

  return service;
}

const defaultService = createBrandingLogoStorage();

module.exports = {
  ...defaultService,
  createBrandingLogoStorage,
  getLogoFilename,
  getAvailableBrandingFilename,
};
