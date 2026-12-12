# Local dev server with caching off, so every edit shows on reload.
# Usage: python3 tools/devserver.py 8790   (run from the project folder)
import http.server, sys, os

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCache).serve_forever()
