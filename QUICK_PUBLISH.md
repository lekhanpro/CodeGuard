# Quick Publish Guide

Follow these steps to publish CodeGuard to VSCode Marketplace:

## 1. Create Publisher Account (One-time setup)

### A. Create Azure DevOps Personal Access Token
1. Go to https://dev.azure.com
2. Sign in with Microsoft account
3. Click profile icon → "Personal access tokens"
4. Click "+ New Token"
5. Set:
   - Name: "VSCode Marketplace"
   - Scopes: **Marketplace > Manage** ✓
6. Copy the token (save it securely!)

### B. Create Publisher
1. Go to https://marketplace.visualstudio.com/manage
2. Sign in
3. Click "Create publisher"
4. Set Publisher ID (e.g., "lekhanpro")
5. Fill in details and create

### C. Login with vsce
```bash
vsce login lekhanpro
# Paste your Personal Access Token when prompted
```

## 2. Update package.json

The publisher field is already set to "lekhanpro". If you want a different publisher name, update it:

```json
{
  "publisher": "your-publisher-id"
}
```

## 3. Compile and Package

```bash
# Compile TypeScript
npm run compile

# Create .vsix package
vsce package
```

This creates `codeguard-0.1.0.vsix`

## 4. Test Locally (Recommended)

```bash
# Install the packaged extension
code --install-extension codeguard-0.1.0.vsix

# Test it in VSCode
# Open a JavaScript/TypeScript file and verify CodeGuard works
```

## 5. Publish to Marketplace

```bash
vsce publish
```

That's it! Your extension will be live at:
```
https://marketplace.visualstudio.com/items?itemName=lekhanpro.codeguard
```

## Future Updates

When you have updates:

```bash
# Update version and publish
vsce publish patch  # 0.1.0 → 0.1.1
vsce publish minor  # 0.1.0 → 0.2.0
vsce publish major  # 0.1.0 → 1.0.0
```

## Troubleshooting

**"Publisher not found"**
- Create publisher at https://marketplace.visualstudio.com/manage
- Update `publisher` field in package.json

**"PAT is invalid"**
- Create new PAT with "Marketplace > Manage" scope
- Run `vsce login your-publisher-id` again

**Need help?**
- See full guide: [PUBLISHING_GUIDE.md](PUBLISHING_GUIDE.md)
- VSCode docs: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
