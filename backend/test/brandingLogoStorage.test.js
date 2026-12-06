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

test('watermark uploads preserve the original filename while stripping path components', (t) => {
  const { service } = createTestStorage(t);

  assert.equal(service.getOriginalBrandingFilename('Custom Watermark Logo.png'), 'Custom Watermark Logo.png');
  assert.equal(service.getOriginalBrandingFilename(String.raw`C:\fakepath\watermark.jpg`), 'watermark.jpg');
  assert.throws(() => service.getOriginalBrandingFilename('../..'), /Invalid branding logo filename/);
});

test('hero banners with original filenames appear in inventory and support migration and deletion', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const filename = 'Spring Campaign Hero.png';
  const assetUrl = `/api/files/branding/${encodeURIComponent(filename)}`;
  const brandingConfig = { heroBanner: assetUrl };
  fs.writeFileSync(path.join(defaultDirectory, filename), 'hero banner');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, defaultDirectory, 'heroBanner');

  assert.deepEqual(
    service.listBrandingFiles(brandingConfig, [allowedRoot])
      .filter((file) => file.assetType === 'heroBanner')
      .map(({ assetType, filename: listedFilename, active, needsMigration }) => ({
        assetType,
        filename: listedFilename,
        active,
        needsMigration,
      })),
    [{ assetType: 'heroBanner', filename, active: true, needsMigration: true }]
  );

  const migration = service.migrateBrandingFile(
    'heroBanner',
    filename,
    defaultDirectory,
    [allowedRoot],
    brandingConfig
  );
  assert.equal(migration.migrated, true);
  assert.equal(migration.file.filename, filename);
  assert.equal(migration.file.sourceDirectory, selectedDirectory);
  assert.equal(fs.readFileSync(path.join(selectedDirectory, filename), 'utf8'), 'hero banner');

  const { brandingConfig: clearedConfig, clearedFields } = service.clearBrandingFileReferences(
    brandingConfig,
    filename,
    selectedDirectory
  );
  assert.deepEqual(clearedFields, ['heroBanner']);
  const deletion = service.deleteBrandingFile(
    'heroBanner',
    filename,
    selectedDirectory,
    [allowedRoot],
    clearedConfig
  );
  assert.equal(deletion.deleted, true);
  assert.equal(fs.existsSync(path.join(selectedDirectory, filename)), false);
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
    addedAt: fs.statSync(path.join(defaultDirectory, filename)).birthtime.toISOString(),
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
    addedAt: fs.statSync(path.join(selectedDirectory, filename)).birthtime.toISOString(),
    active: true,
    needsMigration: false,
  }]);
  assert.throws(
    () => service.deleteBrandingFile('aboutHero', filename, selectedDirectory, [allowedRoot], brandingConfig),
    (error) => error.statusCode === 409 && /active branding file cannot be deleted/i.test(error.message)
  );
});

test('policy page hero and card icon assets resolve from the configured branding folder', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const heroFilename = 'policy-background.jpg';
  const iconFilename = 'policy-icon.png';
  const heroUrl = `/api/files/branding/${heroFilename}`;
  const iconUrl = `/api/files/branding/${iconFilename}`;
  const brandingConfig = {
    privacyPolicyHero: heroUrl,
    privacyPolicyCardIcon: iconUrl,
  };
  fs.writeFileSync(path.join(selectedDirectory, heroFilename), 'policy hero');
  fs.writeFileSync(path.join(selectedDirectory, iconFilename), 'policy icon');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(heroFilename, selectedDirectory, 'privacyPolicyHero');
  service.recordBrandingAssetDirectory(iconFilename, selectedDirectory, 'privacyPolicyCardIcon');

  assert.equal(service.getAssetDirectory(heroFilename, brandingConfig), selectedDirectory);
  assert.equal(service.getAssetDirectory(iconFilename, brandingConfig), selectedDirectory);
  assert.deepEqual(
    service.listBrandingFiles(brandingConfig, [allowedRoot]).map(({ assetType, active }) => ({ assetType, active })),
    [
      { assetType: 'privacyPolicyCardIcon', active: true },
      { assetType: 'privacyPolicyHero', active: true },
    ]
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

test('active file references can be cleared before deleting the selected branding file', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'logo-current.png';
  fs.writeFileSync(path.join(selectedDirectory, filename), 'active logo');
  service.recordBrandingAssetDirectory(filename, selectedDirectory);

  const { brandingConfig, clearedFields } = service.clearBrandingFileReferences(
    {
      logo: `/api/files/branding/${filename}`,
      favicon: `/api/files/branding/${filename}`,
      companyHero: '/api/files/branding/other.png',
    },
    filename,
    selectedDirectory
  );

  assert.deepEqual(clearedFields, ['logo', 'favicon']);
  assert.deepEqual(brandingConfig, { companyHero: '/api/files/branding/other.png' });
  const deletion = service.deleteBrandingFile(
    'logo',
    filename,
    selectedDirectory,
    [allowedRoot],
    brandingConfig
  );
  assert.equal(deletion.deleted, true);
  assert.equal(fs.existsSync(path.join(selectedDirectory, filename)), false);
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

test('profile icon files appear in storage listings and active icons can be migrated', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const filename = 'summer-avatar.png';
  const assetUrl = `/api/files/branding/${filename}`;
  const filePath = path.join(defaultDirectory, filename);
  assert.equal(service.getAvailableBrandingFilename(defaultDirectory, filename), filename);
  fs.writeFileSync(filePath, 'customer icon');
  assert.equal(service.getAvailableBrandingFilename(defaultDirectory, filename), 'summer-avatar1.png');
  service.recordBrandingAssetDirectory(filename, defaultDirectory, 'profileIconCustomer');
  service.saveDirectory(selectedDirectory, [allowedRoot]);

  assert.deepEqual(
    service.listBrandingFiles({ profileIconCustomer: assetUrl }, [allowedRoot]).map((file) => ({
      assetType: file.assetType,
      filename: file.filename,
      active: file.active,
      needsMigration: file.needsMigration,
    })),
    [{
      assetType: 'profileIconCustomer',
      filename,
      active: true,
      needsMigration: true,
    }]
  );

  const migration = service.migrateBrandingFile(
    'profileIconCustomer',
    filename,
    defaultDirectory,
    [allowedRoot],
    { profileIconCustomer: assetUrl }
  );

  assert.equal(migration.migrated, true);
  assert.equal(fs.existsSync(filePath), false);
  assert.equal(fs.readFileSync(path.join(selectedDirectory, filename), 'utf8'), 'customer icon');
  assert.equal(service.getAssetDirectory(filename, { profileIconCustomer: assetUrl }), selectedDirectory);
});

test('watermark logo and favicon files are listed with their roles and can be migrated or deleted', (t) => {
  const { allowedRoot, defaultDirectory, selectedDirectory, service } = createTestStorage(t);
  const logoFilename = 'custom-stamp.png';
  const faviconFilename = 'custom-stamp-icon.jpg';
  const brandingConfig = {
    watermarkLogo: `/api/files/branding/${logoFilename}`,
    watermarkFavicon: `/api/files/branding/${faviconFilename}`,
  };
  fs.writeFileSync(path.join(defaultDirectory, logoFilename), 'watermark logo');
  fs.writeFileSync(path.join(defaultDirectory, faviconFilename), 'watermark favicon');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(logoFilename, defaultDirectory, 'watermarkLogo');
  service.recordBrandingAssetDirectory(faviconFilename, defaultDirectory);

  assert.deepEqual(
    service.listBrandingFiles(brandingConfig, [allowedRoot]).map(({ assetType, filename, active, needsMigration }) => ({
      assetType,
      filename,
      active,
      needsMigration,
    })),
    [
      { assetType: 'watermarkFavicon', filename: faviconFilename, active: true, needsMigration: true },
      { assetType: 'watermarkLogo', filename: logoFilename, active: true, needsMigration: true },
    ]
  );

  const migration = service.migrateBrandingFile(
    'watermarkLogo',
    logoFilename,
    defaultDirectory,
    [allowedRoot],
    brandingConfig
  );
  assert.equal(migration.migrated, true);
  assert.equal(migration.file.sourceDirectory, selectedDirectory);
  assert.equal(fs.existsSync(path.join(defaultDirectory, logoFilename)), false);

  const { brandingConfig: clearedConfig, clearedFields } = service.clearBrandingFileReferences(
    brandingConfig,
    logoFilename,
    selectedDirectory
  );
  assert.deepEqual(clearedFields, ['watermarkLogo']);
  const deletion = service.deleteBrandingFile(
    'watermarkLogo',
    logoFilename,
    selectedDirectory,
    [allowedRoot],
    clearedConfig
  );
  assert.equal(deletion.deleted, true);
  assert.equal(fs.existsSync(path.join(selectedDirectory, logoFilename)), false);
  assert.deepEqual(
    service.listBrandingFiles(clearedConfig, [allowedRoot]).map(({ assetType, filename, active }) => ({
      assetType,
      filename,
      active,
    })),
    [{ assetType: 'watermarkFavicon', filename: faviconFilename, active: true }]
  );
});

test('saved customer banner files appear in the inventory with their folder and type', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'customerBanner.jpg';
  fs.writeFileSync(path.join(selectedDirectory, filename), 'customer banner');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, selectedDirectory);

  const [file] = service.listBrandingFiles({}, [allowedRoot])
    .filter((entry) => entry.filename === filename);

  assert.equal(file.assetType, 'customerBanner');
  assert.equal(file.filename, filename);
  assert.equal(file.sourceDirectory, selectedDirectory);
  assert.equal(file.active, false);
  assert.equal(file.needsMigration, false);
  assert.ok(file.addedAt);
  assert.equal(service.getAssetDirectory(filename, {}), selectedDirectory);
});

test('banner upload names stay original and an active banner can be replaced at the same path', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const filename = 'Spring Campaign.jpg';
  fs.writeFileSync(path.join(selectedDirectory, filename), 'current banner');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(filename, selectedDirectory, 'customerBanner');
  const activeBannerUrl = `/api/files/branding/${encodeURIComponent(filename)}`;

  assert.equal(
    service.getBrandingUploadFilename(selectedDirectory, filename, activeBannerUrl),
    filename
  );
  assert.equal(
    service.getBrandingUploadFilename(selectedDirectory, 'New Banner.png', activeBannerUrl),
    'New Banner.png'
  );
  assert.throws(
    () => service.getBrandingUploadFilename(selectedDirectory, filename, null),
    /already exists; it was not renamed or overwritten/
  );
});

test('banner uploads retain their type for arbitrary filenames and legacy active banners are inferred', (t) => {
  const { allowedRoot, selectedDirectory, service } = createTestStorage(t);
  const uploadedFilename = 'spring-campaign.jpg';
  const legacyFilename = 'winter-promo.jpg';
  fs.writeFileSync(path.join(selectedDirectory, uploadedFilename), 'uploaded banner');
  fs.writeFileSync(path.join(selectedDirectory, legacyFilename), 'legacy banner');
  service.saveDirectory(selectedDirectory, [allowedRoot]);
  service.recordBrandingAssetDirectory(uploadedFilename, selectedDirectory, 'customerBanner');
  service.recordBrandingAssetDirectory(legacyFilename, selectedDirectory);

  const uploadedFile = service.listBrandingFiles({}, [allowedRoot])
    .find((entry) => entry.filename === uploadedFilename);
  const legacyFile = service.listBrandingFiles(
    { customerBanner: `/api/files/branding/${legacyFilename}` },
    [allowedRoot]
  ).find((entry) => entry.filename === legacyFilename);

  assert.equal(uploadedFile.assetType, 'customerBanner');
  assert.equal(uploadedFile.active, false);
  assert.equal(legacyFile.assetType, 'customerBanner');
  assert.equal(legacyFile.active, true);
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
