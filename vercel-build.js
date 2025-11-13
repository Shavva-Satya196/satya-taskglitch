const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Create .env file if it doesn't exist
const envPath = path.join(__dirname, '.env');
if (!fs.existsSync(envPath)) {
  fs.writeFileSync(envPath, 'NODE_ENV=production\n');
}

// Install dependencies and build
console.log('Installing dependencies...');
execSync('npm install --legacy-peer-deps', { stdio: 'inherit' });

console.log('Running build...');
execSync('npm run build', { stdio: 'inherit' });

console.log('Build completed successfully!');
