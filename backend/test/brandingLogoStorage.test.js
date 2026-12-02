const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createBrandingLogoStorage } = require('../services/brandingLogoStorage');

function createTestStorage(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'branding-logo-storage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const defaultDirectory = path.join(root, 'default');
  const selectedDirectoryPath = path.join(root, 'selected');
  fs.mkdirSync(defaultDirectory);
  fs.mkdirSync(selectedDirectoryPath);
  const selectedDirectory = fs.realpathSync(selectedDirectoryPath);
  return {
    allowedRoot: fs.realpathSync(root),
    defaultDirectory,
    selectedDirectory,
    service: createBrandingLogoStorage({
      settingsFile: path.join(root, 'settings', 'branding-logo-storage.json'),
      defaultDirectory,
    }),
    root,
  };
}

test('branding logo destination is saved separately from the active logo location', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  fs.writeFileSync(path.join(defaultDirectory, 'logo.png'), 'logo');

  assert.equal(service.getUploadDirectory(), defaultDirectory);
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  assert.equal(service.getUploadDirectory(), selectedDirectory);
  assert.equal(service.getLogoDirectory('logo.png'), defaultDirectory);
  assert.equal(service.getLogoDetails('/api/files/branding/logo.png').needsMigration, true);
});

test('branding logo migration switches the active location and removes the source file', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const logoPath = path.join(defaultDirectory, 'logo.png');
  const logoContents = Buffer.from('current brand logo');
  fs.writeFileSync(logoPath, logoContents);
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  const result = service.migrateLogo('/api/files/branding/logo.png', [allowedRoot]);

  assert.equal(result.migrated, true);
  assert.equal(result.details.sourceDirectory, selectedDirectory);
  assert.equal(result.details.needsMigration, false);
  assert.deepEqual(fs.readFileSync(path.join(selectedDirectory, 'logo.png')), logoContents);
  assert.equal(fs.existsSync(logoPath), false);
});

test('favicon files use the selected folder and can be migrated independently', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const faviconUrl = '/api/files/branding/favicon.ico';
  const faviconPath = path.join(defaultDirectory, 'favicon.ico');
  const faviconContents = Buffer.from('current website favicon');
  fs.writeFileSync(faviconPath, faviconContents);
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  assert.equal(service.getFaviconDetails(faviconUrl).needsMigration, true);
  const result = service.migrateBrandingAsset(faviconUrl, [allowedRoot], 'website favicon');

  assert.equal(result.migrated, true);
  assert.equal(result.details.sourceDirectory, selectedDirectory);
  assert.deepEqual(fs.readFileSync(path.join(selectedDirectory, 'favicon.ico')), faviconContents);
  assert.equal(fs.existsSync(faviconPath), false);
  assert.equal(
    service.getAssetDirectory('favicon.ico', { favicon: faviconUrl }),
    selectedDirectory
  );
});

test('company hero uploads keep their original filename and add numeric suffixes for collisions', (t) => {
  const { selectedDirectory, service } = createTestStorage(t);
  const filename = 'preview.jpg';

  assert.equal(service.getAvailableBrandingFilename(selectedDirectory, filename), filename);
  fs.writeFileSync(path.join(selectedDirectory, filename), 'first hero');
  assert.equal(service.getAvailableBrandingFilename(selectedDirectory, filename), 'preview1.jpg');
  fs.writeFileSync(path.join(selectedDirectory, 'preview1.jpg'), 'second hero');
  assert.equal(service.getAvailableBrandingFilename(selectedDirectory, filename), 'preview2.jpg');
});

test('branding logo migration does not overwrite a different destination file', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  fs.writeFileSync(path.join(defaultDirectory, 'logo.png'), 'source logo');
  fs.writeFileSync(path.join(selectedDirectory, 'logo.png'), 'different destination file');
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  assert.throws(
    () => service.migrateLogo('/api/files/branding/logo.png', [allowedRoot]),
    /different file named "logo\.png" already exists/i
  );
  assert.equal(fs.readFileSync(path.join(defaultDirectory, 'logo.png'), 'utf8'), 'source logo');
  assert.equal(fs.readFileSync(path.join(selectedDirectory, 'logo.png'), 'utf8'), 'different destination file');
});

test('branding asset migration refuses a symbolic-link destination', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service, root } = createTestStorage(t);
  const sourcePath = path.join(defaultDirectory, 'favicon.ico');
  const destinationPath = path.join(selectedDirectory, 'favicon.ico');
  const linkedPath = path.join(root, 'outside-file');
  fs.writeFileSync(sourcePath, 'source favicon');
  fs.writeFileSync(linkedPath, 'outside contents');
  fs.symlinkSync(linkedPath, destinationPath);
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  assert.throws(
    () => service.migrateBrandingAsset('/api/files/branding/favicon.ico', [allowedRoot], 'website favicon'),
    (error) => error.statusCode === 409 && /non-regular file/i.test(error.message)
  );
  assert.equal(fs.readFileSync(sourcePath, 'utf8'), 'source favicon');
  assert.equal(fs.readFileSync(linkedPath, 'utf8'), 'outside contents');
});

test('branding inventory includes default and historical files and identifies the active one', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service, root } = createTestStorage(t);
  const historicalDirectory = path.join(root, 'historical');
  fs.mkdirSync(historicalDirectory);
  fs.writeFileSync(path.join(defaultDirectory, 'logo1.png'), 'legacy default logo');
  fs.writeFileSync(path.join(historicalDirectory, 'logo-old.png'), 'old logo');
  fs.writeFileSync(path.join(selectedDirectory, 'logo-current.png'), 'current logo');
  service.saveDirectory(historicalDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory('logo-old.png', historicalDirectory);
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory('logo-current.png', selectedDirectory);

  const files = service.listBrandingFiles(
    { logo: '/api/files/branding/logo-current.png' },
    [allowedRoot]
  );

  assert.deepEqual(Object.fromEntries(
    files.map(({ filename, active, needsMigration }) => [
      filename,
      { active, needsMigration },
    ])
  ), {
    'logo-current.png': { active: true, needsMigration: false },
    'logo-old.png': { active: false, needsMigration: true },
    'logo1.png': { active: false, needsMigration: true },
  });
});

test('company-page hero files appear in branding inventory as active and can be migrated', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const filename = 'preview.jpg';
  const assetUrl = `/api/files/branding/${filename}`;
  const brandingConfig = { aboutHero: assetUrl };
  fs.writeFileSync(path.join(defaultDirectory, filename), 'about page hero');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, defaultDirectory, 'aboutHero');

  assert.deepEqual(service.listBrandingFiles(brandingConfig, [allowedRoot]), [{
    assetType: 'aboutHero',
    filename,
    sourceDirectory: fs.realpathSync(defaultDirectory),
    active: true,
    needsMigration: true,
  }]);

  const result = service.migrateBrandingFile(
    'aboutHero',
    filename,
    defaultDirectory,
    [allowedRoot],
    brandingConfig
  );

  assert.equal(result.migrated, true);
  assert.equal(result.file.sourceDirectory, selectedDirectory);
  assert.equal(fs.existsSync(path.join(defaultDirectory, filename)), false);
  assert.deepEqual(service.listBrandingFiles(brandingConfig, [allowedRoot]), [{
    assetType: 'aboutHero',
    filename,
    sourceDirectory: selectedDirectory,
    active: true,
    needsMigration: false,
  }]);
  assert.throws(
    () => service.deleteBrandingFile('aboutHero', filename, selectedDirectory, [allowedRoot], brandingConfig),
    (error) => error.statusCode === 409 && /active branding file cannot be deleted/i.test(error.message)
  );
});

test('migrating an inactive branding file leaves the active file unchanged', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const oldFilename = 'logo-old.png';
  const activeFilename = 'logo-current.png';
  fs.writeFileSync(path.join(defaultDirectory, oldFilename), 'old logo');
  fs.writeFileSync(path.join(selectedDirectory, activeFilename), 'active logo');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(oldFilename, defaultDirectory);
  service.recordBrandingAssetDirectory(activeFilename, selectedDirectory);

  const result = service.migrateBrandingFile(
    'logo',
    oldFilename,
    defaultDirectory,
    [allowedRoot],
    { logo: `/api/files/branding/${activeFilename}` }
  );

  assert.equal(result.migrated, true);
  assert.equal(fs.existsSync(path.join(defaultDirectory, oldFilename)), false);
  assert.equal(fs.readFileSync(path.join(selectedDirectory, oldFilename), 'utf8'), 'old logo');
  assert.equal(service.getLogoDetails(`/api/files/branding/${activeFilename}`).sourceDirectory, selectedDirectory);
});

test('inactive branding files can be deleted but active files are protected', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const oldFilename = 'favicon-old.png';
  const activeFilename = 'favicon-current.png';
  fs.writeFileSync(path.join(defaultDirectory, oldFilename), 'old favicon');
  fs.writeFileSync(path.join(selectedDirectory, activeFilename), 'active favicon');
  service.recordBrandingAssetDirectory(oldFilename, defaultDirectory);
  service.recordBrandingAssetDirectory(activeFilename, selectedDirectory);

  const deleted = service.deleteBrandingFile(
    'favicon',
    oldFilename,
    defaultDirectory,
    [allowedRoot],
    { favicon: `/api/files/branding/${activeFilename}` }
  );
  assert.equal(deleted.deleted, true);
  assert.equal(fs.existsSync(path.join(defaultDirectory, oldFilename)), false);

  assert.throws(
    () => service.deleteBrandingFile(
      'favicon',
      activeFilename,
      selectedDirectory,
      [allowedRoot],
      { favicon: `/api/files/branding/${activeFilename}` }
    ),
    (error) => error.statusCode === 409 && /active branding file cannot be deleted/i.test(error.message)
  );
  assert.equal(fs.readFileSync(path.join(selectedDirectory, activeFilename), 'utf8'), 'active favicon');
});

test('active profile icon URLs resolve from the shared branding folder', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'profileIconCustomer.png';
  const assetUrl = `/api/files/branding/${filename}`;
  fs.writeFileSync(path.join(selectedDirectory, filename), 'customer icon');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, selectedDirectory);

  assert.equal(
    service.getAssetDirectory(filename, { profileIconCustomer: assetUrl }),
    selectedDirectory
  );
});

test('active watermark, banner, and company-page hero images resolve from the shared branding folder', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const fields = [
    'watermarkLogo',
    'watermarkFavicon',
    'heroBanner',
    'customerBanner',
    'contributorBanner',
    'aboutHero',
    'pricingHero',
    'careersHero',
    'contactHero',
  ];
  const brandingConfig = {};
  for (const field of fields) {
    const filename = `${field}.png`;
    const assetUrl = `/api/files/branding/${filename}`;
    fs.writeFileSync(path.join(selectedDirectory, filename), field);
    service.recordBrandingAssetDirectory(filename, selectedDirectory);
    brandingConfig[field] = assetUrl;
  }
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  for (const field of fields) {
    const filename = `${field}.png`;
    assert.equal(service.getAssetDirectory(filename, brandingConfig), selectedDirectory);
  }
});

test('deleting an uploaded company-page hero removes its file and directory mapping', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'aboutHero-upload.png';
  const assetUrl = `/api/files/branding/${filename}`;
  const filePath = path.join(selectedDirectory, filename);
  fs.writeFileSync(filePath, 'about page hero');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, selectedDirectory);

  const result = service.removeBrandingAssetFile(assetUrl, [allowedRoot]);

  assert.deepEqual(result, { removed: true, filename });
  assert.equal(fs.existsSync(filePath), false);
  assert.equal(service.getLogoDirectory(filename), service.getDefaultDirectory());
});

test('removing an uploaded profile icon clears its tracked file for default fallback', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'profileIconAdmin.png';
  const assetUrl = `/api/files/branding/${filename}`;
  const filePath = path.join(selectedDirectory, filename);
  fs.writeFileSync(filePath, 'admin icon');
  service.recordBrandingAssetDirectory(filename, selectedDirectory);

  const result = service.removeBrandingAssetFile(assetUrl, [allowedRoot]);

  assert.deepEqual(result, { removed: true, filename });
  assert.equal(fs.existsSync(filePath), false);
  assert.equal(service.getLogoDirectory(filename), service.getDefaultDirectory());
});
