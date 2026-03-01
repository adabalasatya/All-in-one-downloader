# All Downloader

Modern Next.js web app for downloading:

- Video only
- Audio only (MP3)
- Video with audio (combined)

Supported platforms:

- YouTube
- Twitter (X)
- Instagram
- Snapchat
- Threads

## Requirements

1. Node.js 20+
2. `ffmpeg` installed and available in PATH
3. Internet access on first run if `yt-dlp` is not installed globally

Serverless providers (for example Vercel) are not a good fit for this project because `yt-dlp` and media processing require a persistent server environment. Use a VPS.

If `yt-dlp` is in PATH, the app uses it directly. If it is missing and `YT_DLP_BIN` is not set, the app attempts to download `yt-dlp` automatically into a user cache directory:

- Windows: `%USERPROFILE%\\.all-downloader\\tools`
- Linux/macOS: `~/.all-downloader/tools`

To force specific binaries, set:

- `YT_DLP_BIN` to an absolute yt-dlp executable path
- `FFMPEG_LOCATION` to an ffmpeg folder or executable path

To override the auto-download cache directory, set `ALL_DOWNLOADER_TOOLS_DIR`.

You can copy `.env.example` and adjust `YT_DLP_BIN` / `FFMPEG_LOCATION` if needed.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## VPS Deployment (DigitalOcean / AWS EC2 / Hostinger)

Target OS: Ubuntu 22.04+.

1. Copy project to VPS:
```bash
git clone <your-repo-url> /var/www/all-downloader
cd /var/www/all-downloader
```

2. Install runtime dependencies:
```bash
chmod +x deploy/vps/install-ubuntu.sh
./deploy/vps/install-ubuntu.sh
```

3. Build app:
```bash
npm ci
npm run build
sudo chown -R www-data:www-data /var/www/all-downloader
sudo -u www-data mkdir -p /var/www/all-downloader/.downloads
```

4. Install systemd service:
```bash
sudo cp deploy/vps/all-downloader.service /etc/systemd/system/all-downloader.service
sudo systemctl daemon-reload
sudo systemctl enable all-downloader
sudo systemctl start all-downloader
sudo systemctl status all-downloader
```

5. Configure Nginx reverse proxy:
```bash
sudo cp deploy/vps/nginx-all-downloader.conf /etc/nginx/sites-available/all-downloader
sudo ln -sf /etc/nginx/sites-available/all-downloader /etc/nginx/sites-enabled/all-downloader
sudo nginx -t
sudo systemctl reload nginx
```

6. Optional HTTPS with Certbot:
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## API Endpoints

- `POST /api/info`  
  Inspects URL and returns title, thumbnail, duration, and quality options.

- `POST /api/download`  
  Starts an async download job and returns `jobId`.

- `GET /api/progress/:jobId`  
  Returns current job status and progress.

- `GET /api/file/:jobId`  
  Streams the finished file as an attachment.

## Notes

- Downloads are temporarily stored in `.downloads/`.
- Auto-downloaded tools are stored in `~/.all-downloader/tools` by default.
- In-memory job tracking is used; jobs expire automatically.
- Use only links/content you have rights to download.
