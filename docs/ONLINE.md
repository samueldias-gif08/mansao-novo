# Multiplayer online

O navegador joga pelo servidor WebSocket. O Python mantém sessões, códigos,
convites e salas privadas. O V8 embutido no Python executa o mesmo motor JavaScript
do jogo a 60 passos por segundo e calcula o dano, a vida, as recargas e o
vencedor. O navegador envia comandos numerados e reproduz os quadros de
entrada aprovados pelo servidor. Sprites e cenários continuam sendo
carregados normalmente pelo navegador.

Os dois jogadores usam A/D, W, S, F, G, H, C, V, R e T no próprio teclado.
Os modos solo e local mantêm seus controles habituais.

## Iniciar localmente

É necessário ter Python 3.11 ou superior. No
Windows, use dois terminais na raiz do projeto.

```powershell
python -m pip install -r requirements-online.txt
python online_server.py
```

No Windows, `jogar-online.bat` instala essas dependências quando necessário e
abre o backend e o jogo local. O modo local conecta a `ws://127.0.0.1:8765`,
então serve para duas abas/jogadores no mesmo computador.

```powershell
python serve.py
```

Abra `http://127.0.0.1:8000` em duas janelas independentes. Em ambas,
selecione **Jogar online**. Uma janela copia seu código e a outra envia o
convite. O destinatário aceita e fica à esquerda como Jogador 1. Após ambos
confirmarem os personagens e carregarem o jogo, a contagem em VS leva à luta.
Os dois podem escolher o mesmo personagem.

As duas janelas se conectam por WebSocket mesmo no teste local. O código de
seis dígitos é um convite, e a credencial aleatória de sessão é mantida na aba
para permitir reconexão. Para testar interrupção, deixe a rede de uma janela
offline e reative em menos de 30 segundos. O servidor pausa a luta enquanto
um jogador estiver desconectado. Depois desse prazo, declara abandono.

## Publicar pela internet

1. Publique o backend em um host com Python, um processo persistente e
   suporte a WebSocket. Use o `Dockerfile.online` ou instale as dependências
   e execute `python online_server.py`. Mantenha o processo em uma única
   réplica, pois o estado das salas é mantido em memória.
2. Configure o domínio e o certificado TLS no proxy do host. Encaminhe o
   upgrade WebSocket para a porta do processo Python. O endereço publicado
   deve começar com `wss://`. O TLS deve ser encerrado no proxy.
3. Defina `ONLINE_ORIGINS` com a origem HTTPS exata do frontend. Inclua
   protocolo e domínio, sem o caminho do repositório. Separe origens por
   vírgulas se servir mais de um frontend. Não use curingas.
4. Em `src/online-config.js`, coloque o endereço **real** do backend em
   `window.MANSAO_ONLINE_URL`. Publique o frontend com esse arquivo e mantenha
   backend, manifesto e sprites na mesma revisão.

O GitHub Pages continua publicando somente o frontend estático. Ele aponta
para o backend separado via `wss://`. Nenhuma credencial administrativa
vai no arquivo de configuração do frontend.

Para montar a imagem, use `docker build -f Dockerfile.online -t mansao-online .`.
Em um host com proxy TLS local, execute, substituindo a origem pelo seu site:

```sh
docker run --rm -p 127.0.0.1:8765:8765 \
  -e ONLINE_ORIGINS=https://SEU-USUARIO.github.io mansao-online
```

### Variáveis

| Variável | Desenvolvimento | Produção |
| --- | --- | --- |
| `ONLINE_HOST` | `127.0.0.1` | `0.0.0.0` atrás do proxy |
| `PORT` | `8765` | Porta fornecida pelo host |
| `ONLINE_ORIGINS` | Localhost e 127.0.0.1 nas portas 8000 e 5500 | Origens HTTPS autorizadas |

### Validar em duas redes

Nos dois computadores, abra a mesma URL pública do frontend, um deles em
outra conexão de internet. Envie e aceite um convite, confirme a mesma dupla
de escolhas nos dois lados, complete uma luta, compare vida e resultado, e
repita com desconexão, reconexão e revanche. Confira no navegador que a sessão
está conectada ao endpoint público por WSS e que o indicador mostra latência.
Teste também uma origem diferente e verifique que o proxy retorna a recusa
do WebSocket.

## Sincronização e limites

O servidor valida identidade, sala, fase, sequência e formato dos comandos.
O motor autoritativo aplica as regras de movimento, dano e recarga. O console
do navegador pode alterar a exibição local, mas não muda os cálculos nem o
resultado oficial. Os clientes mantêm alguns passos em buffer e recuperam
quadros faltantes do histórico. Não há rollback especulativo.

Sprites usam interpolação visual entre os passos recebidos. Quadros de
entrada duplicados são indexados pelo passo original e os comandos
atrasados ou repetidos são rejeitados pela sequência de cada participante.

Um reinício do servidor encerra sessões em andamento. A configuração padrão
aceita apenas as origens do servidor de desenvolvimento. A conexão pública,
o certificado e o teste em duas redes dependem da implantação efetiva.

## Testes automatizados

```powershell
python -m unittest discover -s tests -p test_online.py -v
python tests/online_browser.py
```

O primeiro comando sobe uma conexão WebSocket isolada e testa as regras do
servidor e a reprodução do elenco. O segundo precisa do frontend e do
backend iniciados e abre dois processos Chrome, cada um com um perfil
temporário. Use `CHROME`, `ONLINE_TEST_URL` e `ONLINE_TEST_SERVER` para apontar
para o seu executável e para portas diferentes das padrão.
