# ===========================================================================
#  Servidor local de desenvolvimento SEM CACHE.
#  Igual ao "python -m http.server", porém manda cabeçalhos dizendo ao
#  navegador para NUNCA usar a cópia em cache. Assim, toda vez que você
#  recarrega a página, o game.js (e o resto) vem sempre na versão mais nova.
# ===========================================================================
import http.server
import webbrowser
import sys

PORT = 8000
HOST = "127.0.0.1"


class HandlerSemCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Desativa o cache para qualquer arquivo servido.
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


class ServidorJogo(http.server.ThreadingHTTPServer):
    request_queue_size = 128


if __name__ == "__main__":
    url = f"http://{HOST}:{PORT}/index.html"
    with ServidorJogo((HOST, PORT), HandlerSemCache) as httpd:
        print(f"Servidor (SEM cache) em {url}", flush=True)
        print("Deixe esta janela ABERTA enquanto joga. Para parar, FECHE-A.")
        if "--abrir" in sys.argv:
            webbrowser.open(url)
        httpd.serve_forever()
