# Simulador de Drone

Simulador para treinar voo de drone de câmera no estilo DJI (Mini, Air e Mavic), feito em Three.js.
Roda no navegador, no PC (`.exe`) e no Android (`.apk`), com manete ou com alavancas na tela.
O foco é o voo realista: física, vento, obstáculos, GPS, bússola e sinal do controle.

Os programas prontos (`SimuladorDrone.exe` e `SimuladorDrone.apk`) estão nas **Releases** deste repositório.

## Como abrir

- Navegador: abra `index.html` ou dê dois cliques em `Abrir simulador.bat` (abre no Chrome).
- PC: `SimuladorDrone.exe` (portátil, não precisa instalar).
- Android: instale o `SimuladorDrone.apk`. A versão nova instala por cima da antiga, desde que seja assinada com a mesma chave (`empacotar/android/chave.jks`).

## Estrutura

- `index.html`: telas, menus, Ajustes e o HUD.
- `js/three.min.js`: Three.js r128 local. Todos os scripts são clássicos, então funciona abrindo direto do disco (`file://`).
- `js/sim.js`: física pura, a 200 passos por segundo e testável no Node. Inclui os modelos (`setModel`: mini, air, mavic), os modos Cine, Normal e Sport, o vento, as colisões, o telhado inclinado, a calçada, a volta para casa, a bateria e o limite de distância.
- `js/navenv.js`:
  - GPS: satélites tapados por prédios e coisas em cima do drone; câmera de baixo abaixo de 12 m de dia.
  - Bússola: interferência perto de metal e de alta tensão (`world.magSources`).
  - Sinal do piloto até o drone: alcance, atraso, imagem travando e volta para casa sem sinal.
- `js/audio.js`: som sintetizado na hora (sem arquivos de áudio). Hélices, chiado do ar, Doppler, distância até o piloto, bipes de aviso e batida.
- `js/sfx.js`: sons do mundo, também sintetizados. Motores pela rotação e pelo número de cilindros, pneus, água, esteiras, tiros, latidos e pássaros. Só as fontes mais próximas tocam.
- `js/world.js`: monta o mundo.
- `js/util.js`: funções comuns.
- O cenário:
  - `js/city.js`: a cidade e toda a rede de ruas.
  - `js/town.js`: cidade pequena a leste.
  - `js/industry.js`: área industrial ao norte, com galpões, chaminés com fumaça, guindaste girando e alta tensão.
  - `js/training.js`: campo de treino a noroeste, com 20 checkpoints.
  - `js/farm.js`: a fazenda.
  - `js/park.js`: o parque de filmagem a oeste do campo de treino.
  - `js/war.js`: a zona de guerra (trincheiras, bunkers, veículos, soldados, tiros).
  - `js/craft.js`: os modelos 3D do Avata 2, Matrice 350 e Agras T50.
  - `js/fpv.js`: o drone FPV de ataque (física acro, bateria, enlace, OSD, modelo 3D).
  - `js/missions.js`: missões dos drones de trabalho (pulverização com o Agras, inspeção da linha com a Matrice 350) e da zona de guerra (reconhecimento, ataque com granadas, FPV contra tanques, infiltração).
  - `js/focus.js`: modos de foco como no DJI (ActiveTrack, Spotlight, POI).
  - `js/parkextra.js`: ciclistas, pedalinhos do lago novo e placas com o mapa do parque.
  - `js/skate.js`: pista de skate com bowl e os skatistas.
  - `js/hollow.js`: prédios e casas vazados e os portões do desafio "Por dentro dos prédios".
- `js/life.js`: carros, caminhões, pessoas, vacas, galinhas e trator.
- `js/exercises.js`: exercícios, incluindo o Campo de treinamento e o Contra o relógio. No Contra o relógio o sinal não cai.
- `js/input.js`: manete, teclado e ações. `window.__np` é a manete repassada pelo app Android.
- `js/touch.js`: alavancas e botões na tela.
- `js/hud.js`: informações na tela e avisos.
- `js/dust.js`, `js/farm2.js`, `js/spots.js`, `js/profiles.js`, `js/menunav.js`, `js/pilotfig.js`: ver o histórico da v6.
- `js/main.js`: laço principal, câmeras (drone, piloto, atrás), ajustes salvos, escolha rápida de realismo e o que aparece na tela.

## Gerar o .exe e o .apk

No Git Bash:

```bash
bash empacotar/gerar.sh        # os dois
bash empacotar/gerar.sh exe    # só o do PC
bash empacotar/gerar.sh apk    # só o do Android
```

O resultado fica em `dist/`.

### Executável do PC

O `.exe` é feito com Electron e electron-builder (portátil).

Na primeira vez, rode `npm install` dentro de `empacotar/desktop`.

### App do Android

O APK é montado sem Gradle (aapt2, javac, d8, zipalign e apksigner), usando o JDK e o SDK portáteis em `C:\Users\john\AndroidBuild`:

- `jdk/jdk-*`
- `bt/android-*` (build-tools)
- `pf/android-*/android.jar`

Para lançar uma versão nova, aumente `--version-code` e `--version-name` em `gerar.sh` e `version` em `empacotar/desktop/package.json`.

A chave de assinatura é `empacotar/android/chave.jks` (alias `simdrone`, a senha está em `gerar.sh`). **Use sempre a mesma chave.** Com outra chave, o celular não deixa atualizar o app por cima.

## Histórico

### v4

- Modelos Mini, Air e Mavic.
- Aceleração e freada próprias de cada modo; oscilação leve com o drone parado.
- GPS, bússola e sinal realistas, com atraso da imagem.
- Tela limpa: tecla V, clique na alavanca direita ou o botão ◐ no celular.

### v5

- Som do drone e bipes de aviso.
- Ajustes organizados em seções, com a seção "Realismo":
  - escolha rápida entre Tudo realista, Só o básico e Personalizado;
  - som, bipes, bateria (duração, aviso e volta automática), GPS, bússola, sinal e alcance, e atraso da imagem.
- Limite de distância.
- Caixas "Mostrar" para escolher cada item da tela.
- A bateria vem desligada por padrão.

### v6

Recuperada do `SimuladorDrone.exe`, porque o commit original se perdeu.

- Gráficos Leve, Médio e Alto: menos árvores, partículas e detalhes. O celular começa no Leve.
- Fazenda nova ao sul (`js/farm2.js`), com:
  - milho, soja, trigo e cana;
  - pivô central;
  - galpões com máquinas;
  - colheitadeira, trator, pulverizador e caminhonete;
  - bois, porcos e galinhas.
- Poeira e respingos (`js/dust.js`).
- No Voo livre, escolha no mapa do lugar de decolagem, com conferência do lugar (`js/spots.js`).
- Pilotos: perfis com tempo jogado, voos, quedas e recordes (`js/profiles.js`).
- Menu navegável pela manete (`js/menunav.js`).
- Boneco do piloto e, na visão do piloto, as mãos com o controle e o celular (`js/pilotfig.js`).
- No `.exe`, as fotos vão para `Imagens\Simulador de Drone`, e o som liga sem precisar de clique.

### v7 (em andamento)

Etapa 1, correções:

- Física com índice espacial (`Sim.makeIndex` e `Sim.query`): cada passo testa só os obstáculos perto do drone. Ficou 32 vezes mais leve (de 421 para 13 ms de processador por segundo de voo, com 4270 obstáculos).
- Ajustes sem teto, cada um com o seu botão ↺ de padrão de fábrica:
  - acima do valor real aparece um aviso com o máximo real;
  - a física aumenta a inclinação (até 80°) e o empuxo para a velocidade pedida ser alcançada de verdade.
- Câmera do drone:
  - começa no horizonte, como o DJI;
  - a base de pouso tem o tamanho real (55 cm).
- Chão e superfícies grandes divididos em pedaços de até 50 m. Inteiros, eles sumiam com a câmera rente ao chão.
- Som:
  - o drone ligado e parado faz o som da marcha lenta e o chiado do motor;
  - novo `js/sfx.js`, com o som dos veículos (carro, caminhão, trator, colheitadeira, caminhonete).
- Colisões e apoio, encontrados por uma auditoria automática (`testes/audit.js`):
  - bancos com pés e colisão;
  - muros, chaminés, braços de poste e refletores;
  - cercas em todos os trilhos;
  - milharal antigo e canteiros;
  - ninhos apoiados no chão.
- Animais não atravessam mais galpões, cochos, cercas nem paredes (`U.blocked`).

Etapa 2, parque de filmagem (`js/park.js` e `js/filming.js`). O parque tem 300 × 300 m e fica a oeste do campo de treino:

- Lago com margem irregular. Na física é área de água: encostar derruba o drone, e as hélices perto da água levantam névoa.
- Píer de madeira com guarda-corpo (dá para pousar nele).
- Jet ski fazendo oito: acelera, inclina na curva e levanta água. Barco dando a volta.
- Cerca de 150 árvores altas com galhos e copa em tufos. Tudo tem colisão, e dá para voar por baixo da copa.
- Pista em volta do lago com corredores e caminhantes (tipo `loop` em `life.js`). Também há coreto, quiosque, bancos, lixeiras e postes.
- Cachorros acompanham o dono, latem e correm atrás do drone quando ele está baixo.
- Pombos levantam voo quando o drone chega. Pássaros voam em círculos (e desviam), e há patos no lago. Os pássaros cantam nas árvores.
- Novo exercício "Filmagem no parque", com 4 planos e nota: seguir o corredor, órbita no coreto, jet ski e travelling do barco. A nota soma:
  - enquadramento: o alvo no quadro e nos 2/3 centrais;
  - suavidade: trancos de giro, de gimbal e de aceleração;
  - distância, órbita (volta completa, raio e altura constantes) ou paralelo.
- Fazenda nova:
  - 3º galpão fechado, com colheitadeira, plataforma de corte na carreta, trator, adubo e bancada.
  - Barracão aberto (só colunas e telhado), com caminhão graneleiro, trator com plantadeira, caminhonete e tanque de diesel.
  - Silo meio cheio de soja, onde dá para entrar pela porta de inspeção (a 10 m, com escada e plataforma) ou pela escotilha do telhado, e pousar no grão. Dentro dele o GPS e o sinal caem.
  - Segundo silo, elevador de grãos com bicas e cabos de aço, e lugar de decolagem "silos e barracão".
  - Novo tipo de colisão `tube` (`sim.js`): casca de revolução com aberturas, usada nas paredes e no telhado cônico do silo.
- Testes no Chrome sem janela ficam em `testes/`: `npm install` e depois `node run.js`, `node audit.js` ou `node phys.js`.

Etapa 3, zona de guerra (`js/war.js`). A zona fica a leste da indústria: 430 × 530 m, cercada, com torres de vigia.

- **Trincheiras de verdade, abaixo do nível do chão.** Ficam numa grade de células de 1,5 m e têm novo tipo de chão `pit` no `sim.js`. São duas linhas em zigue-zague e uma trincheira de comunicação, com paredes de madeira, sacos de areia e caixotes dos atiradores.
- **Bunkers para explorar por dentro:**
  - abrigos cobertos na trincheira, com beliches, mesa e munição;
  - bunker de comando com corredor e 4 salas (rádio, comando, alojamento, munição), com gerador e luzes;
  - 6 casamatas de concreto com seteiras e porta.
  Debaixo do teto o GPS cai.
- **Veículos:**
  - 7 tanques em posições de terra, alguns com grade anti-drone;
  - blindados e caminhões;
  - patrulha com 2 tanques e um blindado, com som de motor e esteira;
  - 4 antiaéreas de cano duplo;
  - ninhos de metralhadora, dentes de dragão, ouriços, arame farpado, crateras e faixas de árvores queimadas.
- **Mini cidade destruída:** prédios em ruínas com lajes onde dá para pousar, entulho e carros e ônibus destruídos. Os únicos veículos civis da zona estão aí.
- **Cerca de 130 soldados dentro e fora** (trincheiras, abrigos, casamatas, torres, cidade). Eles patrulham, sentam e deitam nos abrigos.
- **Hostilidade** (Ajustes → Zona de guerra), ligada por padrão. Depois que o drone cruza a cerca, os soldados atiram:
  - cada bala é simulada (830 m/s, queda, dispersão, erro de mira e de avanço), então a chance de acertar sai da distância, da velocidade e de o drone estar parado;
  - avistar um drone pequeno demora mais quanto mais longe (e à noite), e quem avista alerta os vizinhos;
  - fuzil atira até uns 110 m, metralhadora até 400 m, e a antiaérea mais longe;
  - tiro na hélice, no motor ou na bateria derruba; tiro na carcaça tira empuxo e faz tremer (`d.dmg`); antiaérea derruba. Drone derrubado = novo voo;
  - traçantes, clarões e estalos das balas passando perto (som com atraso pela distância).
  - Teste medido: pairado a 20 m cai em 4–19 s; a 60 m em 12–22 s; a 120–200 m só a antiaérea alcança (10–80 s, às vezes sobrevive). Uma passagem rápida a 30 m sobrevive cerca de metade das vezes.
- **`War.impact()`** é a interface para o FPV da etapa 4. O tanque só é destruído no motor, no anel da torre ou pela escotilha. Lagarta imobiliza; frente e lateral não fazem efeito; a grade segura o golpe por cima. Não há efeito de explosão, só a mensagem. O drone DJI não destrói nada.
- Lugares de decolagem fora da cerca, a oeste e ao sul.

Etapa 4, drone FPV de ataque (`js/fpv.js`). É o 7" usado em massa na guerra da Ucrânia. Escolha "FPV 7\"" no modelo ou o cartão "Drone FPV de ataque" no menu.
- **Física própria**:
  - corpo rígido em 3D (quaternion);
  - modo ACRO com taxas "Actual" do Betaflight (centro, máximo, expo); ANGLE opcional para treino;
  - empuxo de 4 × 1,9 kgf que cai com a tensão da bateria e com a velocidade do ar pela hélice;
  - arrasto do corpo e da ogiva.
- **Bateria 6S**: Li-ion 8000 mAh ou LiPo 3300 mAh, com queda de tensão (sag), limite de corrente e mAh gastos.
- **Enlace**:
  - vídeo analógico 5,8 GHz com chuvisco pela distância e por obstáculos;
  - bloqueadores (REB) na zona de guerra, quando a hostilidade está ligada;
  - controle ELRS: 1 s sem sinal = failsafe e queda;
  - opção de fibra óptica (imune, 10 km).
- **Ogiva**: o impacto acima de 3 m/s detona e o `War.impact()` diz o que foi destruído. Os soldados atiram no FPV também.
- **Tela**: OSD de óculos (tensão, corrente, mAh, LQ, tempo, velocidade, seta para casa) e câmera inclinada 30° com FOV de 100°. Sem GPS: não volta para casa nem freia.
- **Teste** `node testes/fpv.js`:

  | Medida | Resultado |
  |---|---|
  | Massa com ogiva | 2,83 kg |
  | Pairar | 62% do acelerador, ~27 A, ~14 min |
  | Velocidade máxima | ~110 km/h com ogiva, ~120 km/h sem |
  | Flip | 360° em 0,73 s |
  | Ataque | detona no motor do tanque |

Etapa 5, mais drones (`js/craft.js` tem os modelos 3D; a física fica no `sim.js`). Cada drone tem velocidades, inércia, empuxo, raio de colisão, câmera e som próprios:
- **DJI Avata 2** (377 g): cinewhoop com dutos, pequeno e ágil (8/16 m/s), 23 min.
- **DJI Matrice 350 RTK** (6,5 kg): drone de inspeção grande (até 23 m/s), 55 min. A colisão é pelas hélices de 21".
- **DJI Agras T50** (52 kg + 40 L de calda):
  - o botão da foto liga e desliga a pulverização (16 L/min);
  - o tanque esvazia e o drone fica mais leve: com o tanque cheio tem menos empuxo de sobra e gasta cerca de 2× mais bateria (~7 min; vazio ~15 min);
  - as gotas descem com o ar das hélices e o vento;
  - a colisão é pelo corpo e pelas 4 hélices coaxiais de 54".
- **Teste**: `node testes/modelos.js` mede velocidade, frenagem e consumo de bateria de cada modelo.

Correções depois do primeiro teste do executável v7:
- **Pessoas e bichos não atravessam mais prédios nem uns aos outros.** As pessoas desviam de lado (poste, árvore, banco) ou voltam (prédio). Quem anda solto só escolhe destinos com caminho livre. Pessoas e bichos se afastam uns dos outros. Quem nascia dentro de algo é reposicionado. Teste: `node testes/movers.js`.
- **Zona de guerra:**
  - trincheiras interligadas (ligações norte e sul entre as linhas A e B);
  - segunda entrada larga do bunker de comando, pela linha B;
  - entulho (terra, tábuas, tambores, caixas, pneus, concreto, toras) e floresta densa, com bosques entre as linhas;
  - cartazes com mensagens nas salas do bunker e nos abrigos.
- **Tráfego na zona de guerra:**
  - 7 blindados e caminhões rodam ao acaso numa rede de estradas com pontes sobre as trincheiras;
  - andam na mão direita, mantêm distância, esperam no cruzamento e dão meia-volta se a estrada estiver bloqueada;
  - uma checagem de caixas giradas impede que se atravessem. Teste: `node testes/transito.js`.
- **Carga no drone DJI** (só na zona de guerra):
  - granadas de 40 mm, soltas com o botão da foto;
  - ou carga kamikaze, que detona na batida;
  - o peso reduz velocidade e subida e gasta mais bateria. O Mini quase não sai do chão.
- **Parque maior** (480 × 520 m) com trilha externa, gramados novos e bosque de árvores maiores. Mais árvores grandes (até 24 m) pelo mapa.

Segunda rodada de correções do v7:
- **FPV:**
  - o drone voltava invisível depois de detonar (o "explodiu" ficava gravado no voo seguinte). Corrigido.
  - os sentidos dos comandos foram conferidos por teste e estão certos.
  - no teclado, cada tecla vale meia alavanca; com Shift, a alavanca inteira.
  - o mapa dos controles está nos ajustes.
- **Modo treino do FPV** (ajustes, só no voo livre): bateria infinita, sinal infinito e batidas sem efeito (só avisa "Você bateu em …").
- **Queda de qualquer drone:** na visão da câmera, a imagem vira chuvisco de "sem sinal", com o aviso vermelho por cima.
- **Zona de guerra:**
  - soldados não atravessam paredes nem andam sobre o bunker;
  - crateras fora das trincheiras, estradas e cidades;
  - dois bunkers seguros abertos para decolar, onde ninguém atira;
  - segunda cidade destruída a sudoeste.
- **Reabastecer:** pousar no ponto de decolagem (ou num bunker seguro) e desligar os motores enche o tanque do Agras e recarrega granadas e carga.
- **Parque:**
  - trilhas no bosque e cabanas;
  - casas temáticas abertas, sem porta nem janela: bruxa, doces, castelinho e casa na árvore;
  - parquinho com crianças brincando (balanço, escorregador, gangorra, gira-gira) e famílias fazendo piquenique.
- **Pássaros** pelo mapa todo, menos na zona de guerra.
- **Missões novas:**
  - *Pulverização (Agras):* cobrir 95% do talhão de soja, de 1,5 a 6 m acima da planta e abaixo de 8 m/s. Nota por cobertura, desperdício e tempo.
  - *Inspeção da linha (Matrice 350):* 6 fotos de 4 a 12 m, centralizadas, dos isoladores e topos das torres.
  - Teste: `node testes/missoes.js`.

## Notas técnicas

- Não usar `logarithmicDepthBuffer`, porque as ruas somem. Use `near` 0,1 (0,03 na câmera do drone) e `polygonOffset` na grama.
- Testes no Chrome headless:
  - use uma janela pequena;
  - troque o `requestAnimationFrame` por `setTimeout` para acelerar e volte o real antes de capturar a tela;
  - para testar o som, use `--autoplay-policy=no-user-gesture-required`.
- A física (`js/sim.js`) pode ser testada direto no Node, sem navegador.

Terceira rodada do v7:
- **Menu:** fica sempre na frente (o chuvisco, o OSD e o HUD somem com o menu aberto). Botões com texto curto; as explicações foram para a tela **Ajuda**, com tópicos (comandos, dicas de voo, drones e FPV, zona de guerra, missões, foco e zoom, ajustes) e um botão **?** em cada seção dos Ajustes.
- **Missões da zona de guerra** (hostilidade sempre ligada, nota no fim):
  - Reconhecimento (Mavic 3): fotografe a antiaérea, um tanque, um ninho de metralhadora, o bloqueador e um caminhão; depois pouse no bunker seguro.
  - Ataque com granadas (Mavic 3): destrua os 3 caminhões em movimento; recarregue no bunker seguro.
  - FPV contra tanques: destrua os 2 tanques que andam (escotilha, anel da torre ou motor), com até 3 drones.
  - Infiltração (Avata 2): entre pela trincheira e pouse na mesa de mapas da sala de comando.
- **Foco como no DJI:** ponha uma pessoa, um bicho ou um veículo no meio da tela e aperte **Q** (ou ◎ na tela). **E** troca entre ActiveTrack (segue), Spotlight (a câmera fica no alvo) e POI (órbita).
- **Zoom:** roda do mouse, **Z**/**X** ou os botões +/−. O limite depende do drone: Mini 4x, Air 3x ótico (até 9x), Mavic 3 7x ótico (até 28x), Matrice 56x. O zoom digital alto borra a imagem.
- **Praças das cidades:** cachorros (latem sozinhos de vez em quando, latido mais alto), pombos e passarinhos.
- **Parque:** ciclistas na trilha externa, skatista na praça do coreto, pedalinhos no lago, casal com cachorro e placas com o mapa nas entradas. A filmagem passou a ter 8 planos: parallax no coreto, ActiveTrack do ciclista, revelação do castelinho e zenital do parquinho, além dos 4 de antes.
- Testes novos: `testes/foco.js` (os 3 modos de foco seguindo um alvo andando).

Quarta rodada do v7:
- **Parque maior, com cerca:** gradil verde em volta do parque todo, com portões de tijolo nas entradas. O parque cresceu para oeste (agora 900 × 520 m), e a trilha dos ciclistas dá a volta nele inteiro.
- **Lagos:** o lago velho ficou ~15% maior e só tem o jet ski e o barco. O lago novo (~210 × 140 m, maior que o velho) tem pista em volta, cais em T com 4 vagas, quiosque de aluguel com fila e 8 pedalinhos (cisnes e barquinhos com cobertura). Eles passeiam, desviam uns dos outros e voltam às vagas de vez em quando.
- **Pista de skate** (ao sul do lago novo; lugar de decolagem "Parque (pista de skate)"):
  - bowl de 2,6 m sobre um deque, com escada, além de um par de quarter pipes, funbox, corrimão e escadinha; colisão em tudo (as curvas viram degraus finos);
  - 2 skatistas se revezam no bowl com aéreos, 1 vai e volta nos quarter pipes, 1 anda na funbox e desliza no corrimão;
  - plateia sentada na borda do bowl.
- **Prédios e casas vazados** (contorno azul-claro no mapa e no radar):
  - 6 prédios no centro: 2 túneis no térreo, andar aberto com colunas, corredor em L, átrio aberto no teto e chaminé em S (entra embaixo, sobe por dentro e sai em cima);
  - 2 prédios na cidadezinha: túnel e andar aberto;
  - 8 casas (5 no bairro, 3 na cidadezinha) com porta (amarela, aberta) e janelas abertas na frente e no fundo; nas de 2 andares dá para subir pelo vão do piso e sair pela janela de cima.
- **Desafio "Por dentro dos prédios":** 32 portões passando por todos eles, a partir da base; cada batida soma 3 s; recorde por piloto.
- Testes novos: `testes/vazados.js` (voa por dentro de cada prédio, de cada casa e do bowl com a física de verdade e conta batidas) e `testes/fotos.js` (várias fotos de conferência numa abertura só).
