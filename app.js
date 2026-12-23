// URL de Exportação de Dados da Planilha do Google
const urlPlanilha = 'https://docs.google.com/spreadsheets/d/1xzN1JBC-5Li7csrGOTDq_wADj0AOAafVfCtVYeo99eI/export?format=csv&gid=0';
const urlPlanilhaEstoqueEdit = 'https://docs.google.com/spreadsheets/d/1xzN1JBC-5Li7csrGOTDq_wADj0AOAafVfCtVYeo99eI/gviz/tq?tqx=out:csv&sheet=ESTOQUE%20EDIT';

// Estados Globais da Aplicação
let todosOsCarros = []; 
let carrosEstoqueEdit = {}; // Mapeados por placaReal (Coluna A da aba ESTOQUE EDIT)
let listaFiltradaGlobal = [];
let categoriaAtiva = 'todos';
let filtroPrecoAtivo = 'todos';
let ordenarPorMargemAtivo = false;
let termoPesquisa = '';

// Variáveis para Hashes de Autenticação (Coluna L3 e Coluna U2 da primeira aba)
let hashSenhaMestre = '';
let hashSenhaPostar = '';

// Variavel do Carro em Foco para o Gerador de Post
let carroSelecionadoParaPost = null;
let tagPostSelecionada = "";

// Paginação / Infinite Scroll Configurações
let itensExibidosAtualmente = 0;
const tamanhoDoBlocoPagina = 12;

// Controle da Neve de Natal
let neveAtiva = localStorage.getItem('neveNatalDesativada') !== 'true';
let animacaoNeveId = null;

// Inicialização Automática da Aplicação
document.addEventListener("DOMContentLoaded", () => {
    iniciarNeveNatal();
    exibirSkeletonsIniciais();
    configurarEventosInterface();
    carregarEstoqueComCache();
    carregarEstoqueEditComCache();
});

// =========================================================
// EFEITO DE NEVE SUAVE EM PARALAXE (CANVAS 2D LEVE)
// =========================================================
function iniciarNeveNatal() {
    const canvas = document.getElementById('canvas-neve-natal');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function redimensionar() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    redimensionar();
    window.addEventListener('resize', redimensionar);

    const qtdFlocos = window.innerWidth < 768 ? 28 : 52;
    const flocos = Array.from({ length: qtdFlocos }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 2.6 + 1.2,
        velY: Math.random() * 0.75 + 0.35,
        velX: (Math.random() - 0.5) * 0.45,
        opacidade: Math.random() * 0.55 + 0.25,
        angulo: Math.random() * Math.PI * 2
    }));

    function desenhar() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!neveAtiva) return;

        flocos.forEach(f => {
            f.angulo += 0.015;
            f.y += f.velY;
            f.x += f.velX + Math.sin(f.angulo) * 0.25;

            if (f.y > canvas.height + 5) {
                f.y = -5;
                f.x = Math.random() * canvas.width;
            }
            if (f.x > canvas.width + 5) f.x = -5;
            if (f.x < -5) f.x = canvas.width + 5;

            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${f.opacidade})`;
            ctx.shadowColor = 'rgba(186, 230, 253, 0.8)';
            ctx.shadowBlur = 4;
            ctx.fill();
        });

        animacaoNeveId = requestAnimationFrame(desenhar);
    }

    atualizarEstadoVisualNeve();
    if (neveAtiva) desenhar();
}

function alternarNeveNatal() {
    neveAtiva = !neveAtiva;
    localStorage.setItem('neveNatalDesativada', neveAtiva ? 'false' : 'true');
    atualizarEstadoVisualNeve();

    if (neveAtiva) {
        iniciarNeveNatal();
    } else if (animacaoNeveId) {
        cancelAnimationFrame(animacaoNeveId);
        const canvas = document.getElementById('canvas-neve-natal');
        if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
}

function atualizarEstadoVisualNeve() {
    const btn = document.getElementById('btn-toggle-neve');
    const canvas = document.getElementById('canvas-neve-natal');
    if (canvas) canvas.style.display = neveAtiva ? 'block' : 'none';
    if (btn) {
        btn.style.opacity = neveAtiva ? '1' : '0.5';
        btn.title = neveAtiva ? 'Desativar neve na tela' : 'Ativar neve na tela';
    }
}

// Configuração de Eventos da Interface
function configurarEventosInterface() {
    document.getElementById('campo-pesquisa')?.addEventListener('input', (e) => {
        termoPesquisa = e.target.value.toLowerCase().trim();
        processarEstoque();
    });

    document.getElementById('filtro-preco')?.addEventListener('change', (e) => {
        filtroPrecoAtivo = e.target.value;
        processarEstoque();
    });

    document.querySelectorAll('.btn-filter-pill:not(.btn-margem-toggle)').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.btn-filter-pill:not(.btn-margem-toggle)').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            categoriaAtiva = this.getAttribute('data-cat');
            processarEstoque();
        });
    });

    document.querySelector('.btn-margem-toggle')?.addEventListener('click', function() {
        ordenarPorMargemAtivo = !ordenarPorMargemAtivo;
        this.classList.toggle('active-margem', ordenarPorMargemAtivo);
        processarEstoque();
    });

    document.getElementById('btn-autenticar-loja')?.addEventListener('click', verificarSenhaLoja);
    document.getElementById('btn-desconectar-loja')?.addEventListener('click', sairModoLoja);
    document.getElementById('btn-consultar-placa')?.addEventListener('click', buscarCarroPorPlacaLoja);

    window.addEventListener('scroll', () => {
        if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 500) {
            renderizarProximoBloco();
        }
    });
}

// Exibição de Skeletons (Carregamento Fantasma)
function exibirSkeletonsIniciais() {
    const container = document.getElementById('lista-carros');
    if (!container) return;
    let htmlSkeleton = '';
    for (let i = 0; i < 8; i++) {
        htmlSkeleton += `
            <div class="col">
                <div class="card border-0 bg-white p-2 rounded-4 shadow-sm" style="height: 260px;">
                    <div class="skeleton skeleton-img mb-2"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-text short"></div>
                </div>
            </div>
        `;
    }
    container.innerHTML = htmlSkeleton;
}

// Mecanismo de Carregamento de Dados (Aba Principal)
async function carregarEstoqueComCache() {
    const agora = new Date().getTime();
    try {
        const resposta = await fetch(`${urlPlanilha}&nocache=${agora}`);
        if (!resposta.ok) throw new Error("Erro ao consultar planilha");
        const textoCsv = await resposta.text();
        parsearDadosPlanilha(textoCsv);
        atualizarIndicadorTempoReal();
    } catch (erro) {
        const container = document.getElementById('lista-carros');
        if (container) {
            container.innerHTML = '<div class="text-center w-100 my-5 text-danger"><h6>⚠️ Falha ao carregar estoque. Verifique sua conexão.</h6></div>';
        }
        const txtAtualizacao = document.getElementById('texto-ultima-atualizacao');
        if (txtAtualizacao) txtAtualizacao.innerText = 'Falha na sincronização';
    }
}

function atualizarIndicadorTempoReal() {
    const txtAtualizacao = document.getElementById('texto-ultima-atualizacao');
    if (!txtAtualizacao) return;
    const agora = new Date();
    const horaFormatada = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    txtAtualizacao.innerText = `🎄 Estoque atualizado às ${horaFormatada}`;
}

// Mecanismo de Carregamento da Aba ESTOQUE EDIT (Usada no Botão Postar)
async function carregarEstoqueEditComCache() {
    const agora = new Date().getTime();
    try {
        const resposta = await fetch(`${urlPlanilhaEstoqueEdit}&nocache=${agora}`);
        if (!resposta.ok) return;
        const textoCsv = await resposta.text();
        parsearDadosEstoqueEdit(textoCsv);
    } catch (erro) {
        console.warn("Não foi possível carregar a aba ESTOQUE EDIT:", erro);
    }
}

function parsearDadosEstoqueEdit(textoCsv) {
    Papa.parse(textoCsv, {
        skipEmptyLines: true,
        complete: function(resultados) {
            const lines = resultados.data;
            if (!lines || lines.length <= 1) return;

            const mapaEdit = {};
            const linhasDados = lines.slice(1);

            linhasDados.forEach((linha, index) => {
                if (linha.length < 2 || !linha[1] || linha[1].trim() === "") return;

                const placaKey = linha[0] ? linha[0].toUpperCase().trim() : '';
                if (!placaKey) return;

                const modeloTexto = linha[1].trim();
                mapaEdit[placaKey] = {
                    id: index,
                    placaReal: placaKey, // Coluna A
                    modelo: modeloTexto.replace(/novidade/i, '').replace(/baixou o preco/i, '').replace(/baixou/i, '').trim(), // Coluna B
                    cor: linha[2] || 'N/I', // Coluna C
                    km: formatarKM(linha[3]), // Coluna D
                    fipe: linha[4] || 'N/A', // Coluna E
                    valor: linha[5] || 'N/A', // Coluna F
                    margem: linha[6] || 'N/I' // Coluna G
                };
            });

            carrosEstoqueEdit = mapaEdit;
        }
    });
}

// Normaliza o valor da célula de senha: se já for um hash SHA-256 (64 hex chars), usa direto; senão gera o SHA-256
function obterHashSeguro(valorCelula) {
    const limpo = valorCelula.trim();
    if (/^[a-fA-F0-9]{64}$/.test(limpo)) {
        return limpo.toLowerCase();
    }
    return CryptoJS.SHA256(limpo).toString();
}

// Parser de Dados PapaParse
function parsearDadosPlanilha(textoCsv) {
    Papa.parse(textoCsv, {
        skipEmptyLines: true,
        complete: function(resultados) {
            const lines = resultados.data;
            if (lines.length === 0) return;

            let fraseDestaque = "";
            let linkGrupoWpp = "";

            // Leitura da frase do banner (Linha 2, Coluna L / índice 11)
            if (lines.length > 1 && lines[1] && lines[1][11]) {
                fraseDestaque = lines[1][11].trim();
            }

            // Leitura da Senha de Postar (Linha 2, Coluna U / índice 20)
            if (lines.length > 1 && lines[1] && lines[1][20]) {
                const valU2 = lines[1][20].trim();
                if (valU2 !== "") {
                    hashSenhaPostar = obterHashSeguro(valU2);
                }
            }

            // Busca por Link do WhatsApp nas primeiras linhas
            for (let r = 0; r < Math.min(lines.length, 5); r++) {
                for (let c = 0; c < lines[r].length; c++) {
                    const celula = lines[r][c] ? lines[r][c].trim() : '';
                    if (celula.includes('chat.whatsapp.com') || (celula.startsWith('http') && celula.includes('wa.me'))) {
                        linkGrupoWpp = celula;
                        break;
                    }
                }
                if (linkGrupoWpp) break;
            }

            // Busca pela Senha Mestre do Modo Loja (Linha 3, Coluna L / índice 11)
            if (lines.length > 2 && lines[2] && lines[2][11]) {
                const valL3 = lines[2][11].trim();
                if (valL3 !== "" && !valL3.startsWith('http')) {
                    hashSenhaMestre = obterHashSeguro(valL3);
                }
            }

            gerenciarBannerDestaque(fraseDestaque, linkGrupoWpp);

            const linhasDados = lines.slice(1);
            let disponiveis = [];
            let vendidos = [];
            let novidadesParaLetreiro = [];

            linhasDados.forEach((linha, index) => {
                if (linha.length < 2 || !linha[1] || linha[1].trim() === "") return;

                const txtStatusH = linha[7] ? linha[7].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : 'disponivel';
                const txtStatusI = linha[8] ? linha[8].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : '';
                
                const ehNovidade = txtStatusH.includes('novidade') || txtStatusI.includes('novidade');
                const ehBaixou = txtStatusH.includes('baixou') || txtStatusI.includes('baixou') || txtStatusH.includes('preco');
                const modeloTexto = linha[1].trim();

                let linkVideoInput = (linha.length > 10 && linha[10] && linha[10].trim().startsWith('http')) ? linha[10].trim() : '';
                let linkLaudoInput = (linha.length > 12 && linha[12] && linha[12].trim().startsWith('http')) ? linha[12].trim() : '';

                // Mapeamento Direto das Colunas A até H
                const carro = {
                    id: index,
                    placaReal: linha[0] ? linha[0].toUpperCase().trim() : 'N/I', // Coluna A
                    placa: linha[0] ? '*****' + linha[0].trim().slice(-2) : 'N/I',
                    modelo: modeloTexto.replace(/novidade/i, '').replace(/baixou o preco/i, '').replace(/baixou/i, '').trim(), // Coluna B
                    cor: linha[2] || 'N/I', // Coluna C
                    km: formatarKM(linha[3]), // Coluna D
                    fipe: linha[4] || 'N/A', // Coluna E
                    valor: linha[5] || 'N/A', // Coluna F
                    valorNumerico: converterPrecoParaNumero(linha[5]),
                    margem: linha[6] || 'N/I', // Coluna G
                    status: txtStatusH, // Coluna H
                    fotoCapa: linha[8] ? linha[8].trim() : '',
                    fotosCarrossel: linha[9] || '',
                    videoUrl: linkVideoInput,
                    descricao: linkVideoInput ? '' : (linha[10] || ''),
                    carroceria: identificarCarroceria(modeloTexto),
                    novidade: ehNovidade,
                    baixouPreco: ehBaixou,
                    laudoUrl: linkLaudoInput 
                };

                if (carro.status.includes('vendido')) {
                    vendidos.push(carro);
                } else {
                    disponiveis.push(carro);
                    if (ehNovidade) novidadesParaLetreiro.push(carro);
                }
            });

            todosOsCarros = [...disponiveis, ...vendidos];
            montarFaixaLetreiro(novidadesParaLetreiro);
            processarEstoque();
        }
    });
}

// Helpers
function formatarKM(val) {
    if (!val || val === 'N/I') return 'N/I';
    let limpo = String(val).replace(/[^\d]/g, '');
    if (!limpo) return val;
    return parseInt(limpo, 10).toLocaleString('pt-BR') + ' KM';
}

function converterPrecoParaNumero(texto) {
    if (!texto) return 0;
    let limpo = texto.replace(/[^\d,]/g, '').replace(',', '.');
    return parseFloat(limpo) || 0;
}

function identificarCarroceria(modelo) {
    const m = modelo.toLowerCase();
    if (/\b(hilux|s10|toro|ranger|oroch|saveiro|strada|montana|fiorino|frontier|amarok|l200|ram|titano)\b/.test(m)) return 'picape';
    if (/\b(compass|creta|renegade|kicks|tracker|hr-v|duster|t-cross|nivus|pulse|fastback|ix35|sportage|captur)\b/.test(m)) return 'suv';
    if (/\b(corolla|civic|prisma|sentra|cronos|logan|virtus|voyage|city|versa|siena|cruze)\b/.test(m)) return 'sedan';
    if (/\b(onix|gol|hb20|uno|palio|sandero|ka|argo|polo|mobi|up|fiesta|fox|c3|208)\b/.test(m)) return 'hatch';
    return 'outros';
}

function gerenciarBannerDestaque(frase, link) {
    const box = document.getElementById('box-banner-destaque');
    if (!box) return;

    const inner = document.getElementById('banner-grupo-inner');
    const infoBox = document.getElementById('banner-grupo-info');
    const elTexto = document.getElementById('texto-banner-destaque');
    const containerBotao = document.getElementById('container-botao-banner');
    const linkFinal = (link && link.startsWith('http')) ? link : 'https://chat.whatsapp.com/GT8Vln7JuSaLSnzij94JlY';
    const temFrasePlanilha = frase && frase !== "" && frase.toLowerCase() !== "null";

    if (temFrasePlanilha) {
        if (elTexto) elTexto.innerText = frase;
        if (infoBox) infoBox.style.display = "flex";
        if (inner) inner.classList.add("com-texto");
    } else {
        if (elTexto) elTexto.innerText = "";
        if (infoBox) infoBox.style.display = "none";
        if (inner) inner.classList.remove("com-texto");
    }

    if (containerBotao) {
        containerBotao.innerHTML = `
            <a href="${linkFinal}" target="_blank" rel="noopener noreferrer" class="btn btn-grupo-wpp d-inline-flex align-items-center gap-2">
                <i class="bi bi-whatsapp fs-6"></i> Entre no Grupo de Repasse
            </a>`;
    }
    box.style.display = "block";
}

function montarFaixaLetreiro(listaNovidades) {
    const divFaixa = document.getElementById('faixa-letreiro-container');
    const conteudoFaixa = document.getElementById('faixa-letreiro-conteudo');
    if (!divFaixa || !conteudoFaixa) return;

    if (listaNovidades.length === 0) { 
        divFaixa.style.display = 'none'; 
        return; 
    }

    let htmlLetreiro = "";
    const triplicado = [...listaNovidades, ...listaNovidades, ...listaNovidades];
    triplicado.forEach(carro => {
        htmlLetreiro += `<span class="item-ticker" onclick="abrirModalDetalhesDirect(${carro.id})"><span class="text-warning fw-bold">🎄 ESPECIAL DE NATAL:</span> ${carro.modelo} → <span class="text-success fw-bold">Lucro: ${carro.margem}</span></span>`;
    });
    conteudoFaixa.innerHTML = htmlLetreiro;
    divFaixa.style.display = 'block';
}

function processarEstoque() {
    let filtrados = [...todosOsCarros];

    if (categoriaAtiva === 'novidades') {
        filtrados = filtrados.filter(c => c.novidade && !c.status.includes('vendido'));
    } else if (categoriaAtiva === 'baixou') {
        filtrados = filtrados.filter(c => c.baixouPreco && !c.status.includes('vendido'));
    } else if (categoriaAtiva !== 'todos') {
        filtrados = filtrados.filter(c => c.carroceria === categoriaAtiva);
    }

    if (filtroPrecoAtivo === 'ate-50k') {
        filtrados = filtrados.filter(c => c.valorNumerico > 0 && c.valorNumerico <= 50000);
    } else if (filtroPrecoAtivo === '50k-80k') {
        filtrados = filtrados.filter(c => c.valorNumerico > 50000 && c.valorNumerico <= 80000);
    } else if (filtroPrecoAtivo === 'acima-80k') {
        filtrados = filtrados.filter(c => c.valorNumerico > 80000);
    }

    if (termoPesquisa !== '') {
        filtrados = filtrados.filter(c => 
            c.modelo.toLowerCase().includes(termoPesquisa) ||
            c.cor.toLowerCase().includes(termoPesquisa) ||
            c.placaReal.toLowerCase().includes(termoPesquisa)
        );
    }

    if (ordenarPorMargemAtivo) {
        filtrados.sort((a, b) => converterPrecoParaNumero(b.margem) - converterPrecoParaNumero(a.margem));
    }

    listaFiltradaGlobal = filtrados;
    const elContador = document.getElementById('contador-veiculos');
    if (elContador) elContador.innerText = `${listaFiltradaGlobal.length} veículos encontrados`;

    itensExibidosAtualmente = 0;
    const container = document.getElementById('lista-carros');
    if (container) container.innerHTML = '';
    renderizarProximoBloco();
}

function renderizarProximoBloco() {
    if (itensExibidosAtualmente >= listaFiltradaGlobal.length) return;

    const container = document.getElementById('lista-carros');
    if (!container) return;
    const limite = Math.min(itensExibidosAtualmente + tamanhoDoBlocoPagina, listaFiltradaGlobal.length);

    // Verifica se a sessão do modo postar está ativa
    const modoPostarAtivo = localStorage.getItem('modoPostarPermitido') === 'true';

    // Chapeuzinho de Papai Noel SVG para o canto esquerdo de cada card
    const gorroCardSvg = `
        <svg class="gorro-card-natal" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M10 44 C14 18, 36 10, 52 24 C46 26, 42 32, 44 44 Z" fill="#dc2626"/>
            <path d="M46 22 C52 22, 56 28, 54 34 C50 32, 47 27, 46 22 Z" fill="#b91c1c"/>
            <circle cx="55" cy="34" r="5.5" fill="#ffffff"/>
            <rect x="7" y="40" width="40" height="8" rx="4" fill="#ffffff"/>
        </svg>
    `;

    for (let i = itensExibidosAtualmente; i < limite; i++) {
        const carro = listaFiltradaGlobal[i];
        const esVendido = carro.status.includes('vendido');
        const classeStatus = esVendido ? 'tag-status-vendido' : 'tag-status-disponivel';
        const textoStatus = esVendido ? 'RESERVADO' : 'DISPONÍVEL';
        
        const fotoUrl = carro.fotoCapa.startsWith('http') ? converterLinkDrive(carro.fotoCapa) : 'https://placehold.co/600x400/0f172a/ffffff?text=ARIEL_UNIDAS';
        
        const badgeNovidade = (carro.novidade && !esVendido) ? `<span class="tag-feature tag-feature-novidade">🎁 NOVIDADE</span>` : '';
        const badgeBaixou = (carro.baixouPreco && !esVendido) ? `<span class="tag-feature tag-feature-baixou">🎅 BAIXOU</span>` : '';
        const badgeVideo = (carro.videoUrl && !esVendido) ? `<span class="tag-feature tag-feature-video"><i class="bi bi-play-btn-fill"></i> VÍDEO</span>` : '';
        const badgeLaudo = (carro.laudoUrl && !esVendido) ? `<span class="tag-feature tag-feature-laudo"><i class="bi bi-file-earmark-check-fill"></i> LAUDO OK</span>` : '';

        // Botão "Postar" visível apenas se o modo postar estiver ativo
        const btnPostarHtml = modoPostarAtivo ? `
            <button class="btn btn-sm btn-success rounded-pill fw-bold px-2 py-1 small" onclick="event.stopPropagation(); abrirModalGeradorPost(${carro.id})">
                <i class="bi bi-share-fill"></i> Postar
            </button>
        ` : '';

        const cardHtml = `
            <div class="col animation-fade-in" onclick="abrirModalDetalhesDirect(${carro.id})">
                <div class="card-vehicle-wrapper">
                    ${gorroCardSvg}
                    <div class="card-vehicle">
                        <div class="img-vehicle-wrapper">
                            <span class="tag-status ${classeStatus}">${textoStatus}</span>
                            <div class="tags-feature-stack">
                                ${badgeNovidade}
                                ${badgeBaixou}
                                ${badgeVideo}
                                ${badgeLaudo}
                            </div>
                            <img src="${fotoUrl}" class="img-vehicle" loading="lazy" alt="${carro.modelo}" onerror="tratarImagemQuebrada(this)">
                        </div>
                        <div class="card-vehicle-body">
                            <div>
                                <h5 class="vehicle-title text-truncate" title="${carro.modelo}">${carro.modelo}</h5>
                                <div class="specs-grid">
                                    <div class="spec-pill"><span>Placa</span>${carro.placa}</div>
                                    <div class="spec-pill text-truncate"><span>Cor</span>${carro.cor}</div>
                                    <div class="spec-pill text-truncate"><span>KM</span>${carro.km}</div>
                                    <div class="spec-pill text-truncate"><span>Margem</span><span class="text-success fw-bold p-0 m-0" style="font-size:0.68rem;">${carro.margem}</span></div>
                                </div>
                            </div>
                            <div class="price-container d-flex align-items-center justify-content-between mt-2">
                                <div><span class="price-label">REPASSE</span><span class="price-value">${carro.valor}</span></div>
                                <div class="d-flex gap-1">
                                    ${btnPostarHtml}
                                    <span class="btn btn-sm btn-outline-danger rounded-pill btn-acessar-card fw-bold">Ver</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', cardHtml);
    }
    itensExibidosAtualmente = limite;
}

function tratarImagemQuebrada(imagemElemento) {
    imagemElemento.onerror = null; 
    imagemElemento.src = 'https://placehold.co/600x400/090d16/ffffff?text=Imagem+em+Atualização';
}

function converterLinkDrive(link) {
    if (link.includes('drive.google.com')) {
        return 'https://lh3.googleusercontent.com/d/' + (link.includes('id=') ? link.split('id=')[1].split('&')[0] : link.split('/d/')[1].split('/')[0]);
    }
    return link;
}

// Modal de Detalhes
function abrirModalDetalhesDirect(idCarro) {
    const carro = todosOsCarros.find(c => c.id === idCarro);
    if (!carro) return;

    document.getElementById('modalModelo').innerText = carro.modelo;
    document.getElementById('modalValor').innerText = carro.valor;
    document.getElementById('modalMargem').innerText = carro.margem;
    document.getElementById('modalFipe').innerText = carro.fipe;
    document.getElementById('modalPlaca').innerText = carro.placa; 
    document.getElementById('modalCor').innerText = carro.cor;
    document.getElementById('modalKm').innerText = carro.km;
    document.getElementById('modalCarroceria').innerText = carro.carroceria;

    const elDescricao = document.getElementById('modalDescricao');
    if (elDescricao) elDescricao.innerText = carro.descricao;

    const containerLaudo = document.getElementById('modalLaudoContainer');
    if (containerLaudo) {
        let htmlBotoes = '';
        if (carro.videoUrl && carro.videoUrl !== '') {
            htmlBotoes += `
                <a href="${carro.videoUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-danger btn-sm w-100 rounded-3 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm mb-2" style="background-color:#dc2626; border:none;">
                    <i class="bi bi-play-circle-fill fs-6"></i> Assistir Vídeo do Veículo
                </a>
            `;
        }
        if (carro.laudoUrl && carro.laudoUrl !== '') {
            htmlBotoes += `
                <a href="${carro.laudoUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm w-100 rounded-3 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm" style="background-color:#1e3a8a; border:none;">
                    <i class="bi bi-file-earmark-check-fill fs-6"></i> Visualizar Laudo Cautelar
                </a>
            `;
        }
        containerLaudo.innerHTML = htmlBotoes;
    }

    const containerFotos = document.getElementById('modalFotosContainer');
    containerFotos.innerHTML = '';
    
    let arrFotos = [];
    if (carro.fotoCapa !== '') arrFotos.push(carro.fotoCapa);
    if (carro.fotosCarrossel !== '') {
        arrFotos = arrFotos.concat(carro.fotosCarrossel.split(',').map(f => f.trim()).filter(f => f !== ''));
    }
    if (arrFotos.length === 0) arrFotos.push('https://placehold.co/600x400/0f172a/ffffff?text=ARIEL_UNIDAS');

    arrFotos.forEach((foto, index) => {
        const urlLimpa = converterLinkDrive(foto);
        containerFotos.innerHTML += `
            <div class="carousel-item ${index === 0 ? 'active' : ''}">
                <img src="${urlLimpa}" class="modal-carousel-img" alt="Foto" onerror="tratarImagemQuebrada(this)">
            </div>
        `;
    });

    document.getElementById('btn-compartilhar-nativo').onclick = function() {
        const payloadTexto = `🎄 Especial de Natal — Repasse: *${carro.modelo}*\n💰 Valor de Lote: ${carro.valor}\n📈 Tabela FIPE: ${carro.fipe}\n🎨 Cor: ${carro.cor} | 🧭 KM: ${carro.km}\n\nConfira as imagens direto no catálogo completo!`;
        if (navigator.share) {
            navigator.share({ title: carro.modelo, text: payloadTexto, url: window.location.href }).catch(() => {});
        } else {
            navigator.clipboard.writeText(payloadTexto);
            alert('Ficha copiada para a área de transferência!');
        }
    };

    const esVendido = carro.status.includes('vendido');
    const containerBotao = document.getElementById('modalBotaoWppContainer');
    if (!esVendido) {
        const msg = encodeURIComponent(`Olá Ariel Coimbra, estou avaliando o veículo *${carro.modelo}* (Placa: ${carro.placaReal}) no Especial de Natal do catálogo digital e gostaria de iniciar a negociação.`);
        containerBotao.innerHTML = `<a href="https://wa.me/5551986597751?text=${msg}" target="_blank" rel="noopener noreferrer" class="btn btn-success w-100 py-1.5 fw-bold rounded-3 d-flex align-items-center justify-content-center gap-1.5 small"><i class="bi bi-whatsapp"></i> Negociar</a>`;
    } else {
        containerBotao.innerHTML = `<button class="btn btn-secondary w-100 py-1.5 rounded-3 small" disabled>Reservado</button>`;
    }

    new bootstrap.Modal(document.getElementById('modalDetalhes')).show();
}

// Funções do Menu Administrativo (3 Pontinhos)
function abrirModalOpcoesAdmin() {
    document.getElementById('input-loja-senha').value = '';
    document.getElementById('input-postar-senha').value = '';
    document.getElementById('input-loja-placa').value = '';
    document.getElementById('resultado-busca-loja').innerHTML = '';

    const lojaPermitida = localStorage.getItem('modoLojaPermitido') === 'true';
    document.getElementById('etapa-loja-senha').style.display = lojaPermitida ? 'none' : 'block';
    document.getElementById('etapa-loja-placa').style.display = lojaPermitida ? 'block' : 'none';

    const postarPermitido = localStorage.getItem('modoPostarPermitido') === 'true';
    document.getElementById('etapa-postar-senha').style.display = postarPermitido ? 'none' : 'block';
    document.getElementById('etapa-postar-ativo').style.display = postarPermitido ? 'block' : 'none';

    new bootstrap.Modal(document.getElementById('modalLoja')).show();
}

function verificarSenhaLoja() {
    const digitada = document.getElementById('input-loja-senha').value.trim();
    if (!digitada) return alert('Digite a senha!');
    
    const hashDigitado = CryptoJS.SHA256(digitada).toString().toLowerCase();
    if (hashSenhaMestre !== '' && hashDigitado === hashSenhaMestre) {
        localStorage.setItem('modoLojaPermitido', 'true');
        document.getElementById('etapa-loja-senha').style.display = 'none';
        document.getElementById('etapa-loja-placa').style.display = 'block';
    } else {
        alert('Código de segurança incorreto.');
    }
}

function sairModoLoja() {
    localStorage.removeItem('modoLojaPermitido');
    document.getElementById('etapa-loja-senha').style.display = 'block';
    document.getElementById('etapa-loja-placa').style.display = 'none';
    document.getElementById('resultado-busca-loja').innerHTML = '';
}

function buscarCarroPorPlacaLoja() {
    const placaBuscada = document.getElementById('input-loja-placa').value.toUpperCase().trim();
    const divResultado = document.getElementById('resultado-busca-loja');
    if (!placaBuscada) return alert('Insira a placa para pesquisa.');

    const carro = todosOsCarros.find(c => c.placaReal === placaBuscada);
    if (carro) {
        divResultado.innerHTML = `
            <div class="card border-0 text-start rounded-4 shadow-sm bg-light">
                <div class="card-body p-3">
                    <h6 class="fw-bold text-dark mb-2">${carro.modelo}</h6>
                    <p class="mb-1 small"><strong>Placa:</strong> <span class="badge bg-dark rounded-2">${carro.placaReal}</span></p>
                    <p class="mb-1 small"><strong>Margem:</strong> <span class="text-success fw-bold">${carro.margem}</span></p>
                    <p class="mb-3 small"><strong>Lote:</strong> <span class="text-primary fw-bold">${carro.valor}</span></p>
                    <button class="btn btn-dark w-100 btn-sm" onclick="fecharLojaEVerCarroDireto(${carro.id})">Visualizar Fotos</button>
                </div>
            </div>
        `;
    } else {
        divResultado.innerHTML = `<div class="alert alert-danger py-2 small rounded-3">Nenhum veículo com a placa "${placaBuscada}".</div>`;
    }
}

function fecharLojaEVerCarroDireto(idCarro) {
    bootstrap.Modal.getInstance(document.getElementById('modalLoja')).hide();
    const carro = todosOsCarros.find(c => c.id === idCarro);
    abrirModalDetalhesDirect(idCarro);
    document.getElementById('modalPlaca').innerHTML = `<span class="badge bg-warning text-dark px-2 py-1 fw-bold">${carro.placaReal}</span>`;
}

// Funções do Modo Postar (Senha da Coluna U, Linha 2)
function verificarSenhaPostar() {
    const digitada = document.getElementById('input-postar-senha').value.trim();
    if (!digitada) return alert('Digite a senha de postagem!');

    const hashDigitado = CryptoJS.SHA256(digitada).toString().toLowerCase();

    if (hashSenhaPostar !== '' && hashDigitado === hashSenhaPostar) {
        localStorage.setItem('modoPostarPermitido', 'true');
        document.getElementById('etapa-postar-senha').style.display = 'none';
        document.getElementById('etapa-postar-ativo').style.display = 'block';
        alert('Modo Postar ativado!');
        bootstrap.Modal.getInstance(document.getElementById('modalLoja')).hide();
        processarEstoque(); // Atualiza a tela exibindo os botões "Postar" nos cards
    } else {
        alert('Senha de postagem incorreta.');
    }
}

function desativarModoPostar() {
    localStorage.removeItem('modoPostarPermitido');
    document.getElementById('etapa-postar-senha').style.display = 'block';
    document.getElementById('etapa-postar-ativo').style.display = 'none';
    alert('Modo Postar desativado.');
    processarEstoque();
}

// Funções do Gerador de Ofertas WhatsApp (Dados da aba ESTOQUE EDIT)
function abrirModalGeradorPost(idCarro) {
    const carroBase = todosOsCarros.find(c => c.id === idCarro);
    if (!carroBase) return;

    const carroEditado = carrosEstoqueEdit[carroBase.placaReal];
    carroSelecionadoParaPost = carroEditado ? { ...carroBase, ...carroEditado } : carroBase;
    tagPostSelecionada = "";

    document.getElementById('postFraseTopo').value = "";
    document.getElementById('notificacaoPost').innerText = "";

    document.querySelectorAll('.btn-tag-post').forEach(b => {
        b.classList.remove('active', 'btn-primary');
        b.classList.add('btn-outline-secondary');
    });
    const btnSemTag = document.getElementById('btn-tag-sem');
    if (btnSemTag) {
        btnSemTag.classList.remove('btn-outline-secondary');
        btnSemTag.classList.add('active', 'btn-primary');
    }

    atualizarTextoGerado();
    new bootstrap.Modal(document.getElementById('modalGeradorPost')).show();
}

function selecionarTagPost(textoTag, elemento) {
    tagPostSelecionada = textoTag;
    document.querySelectorAll('.btn-tag-post').forEach(btn => {
        btn.classList.remove('active', 'btn-primary');
        btn.classList.add('btn-outline-secondary');
    });
    elemento.classList.remove('btn-outline-secondary');
    elemento.classList.add('active', 'btn-primary');
    atualizarTextoGerado();
}

function atualizarTextoGerado() {
    if (!carroSelecionadoParaPost) return;

    const c = carroSelecionadoParaPost;
    const fraseTopo = document.getElementById('postFraseTopo').value.trim();
    let topoFormatado = fraseTopo !== "" ? fraseTopo + "\n\n" : "";

    const mensagemFinal = `${topoFormatado}${tagPostSelecionada}🚗 ${c.modelo}
📍 KM: ${c.km}
🎨 Cor: ${c.cor}
💰 Preço: ${c.valor}
📊 FIPE: ${c.fipe}
🤑 Margem: ${c.margem}
✅ IPVA 2027 PAGO!`;

    document.getElementById('textoPostPronto').innerText = mensagemFinal;
}

function copiarTextoPost() {
    const texto = document.getElementById('textoPostPronto').innerText;
    const notificacao = document.getElementById('notificacaoPost');
    navigator.clipboard.writeText(texto).then(() => {
        notificacao.className = 'text-success text-center fw-bold small mt-2';
        notificacao.innerText = "✓ Texto copiado com sucesso!";
    });
}

// Converte uma imagem em Blob PNG via Canvas para gravação simultânea na área de transferência
async function converterImagemParaPngBlob(urlImagem) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('Falha ao gerar PNG'));
                }, 'image/png');
            } catch (e) {
                reject(e);
            }
        };
        img.onerror = () => reject(new Error('Erro ao carregar imagem com CORS'));
        const separador = urlImagem.includes('?') ? '&' : '?';
        img.src = `${urlImagem}${separador}cb=${Date.now()}`;
    });
}

async function copiarImagemETextoPost() {
    if (!carroSelecionadoParaPost) return;

    const texto = document.getElementById('textoPostPronto').innerText;
    const notificacao = document.getElementById('notificacaoPost');
    const btn = document.getElementById('btn-copiar-imagem-texto');
    const fotoOriginal = carroSelecionadoParaPost.fotoCapa;

    if (!fotoOriginal || !fotoOriginal.startsWith('http')) {
        await navigator.clipboard.writeText(texto);
        notificacao.className = 'text-warning text-center fw-bold small mt-2';
        notificacao.innerText = "⚠️ Veículo sem foto válida — apenas o texto foi copiado!";
        return;
    }

    const urlFoto = converterLinkDrive(fotoOriginal);
    const htmlOriginalBtn = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Preparando...';

    try {
        const pngBlob = await converterImagemParaPngBlob(urlFoto);

        // No celular: usa gaveta nativa de compartilhamento (envia foto + legenda direto pro WhatsApp)
        const ehMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (ehMobile && navigator.canShare) {
            const arquivo = new File([pngBlob], 'oferta-unidas.png', { type: 'image/png' });
            if (navigator.canShare({ files: [arquivo] })) {
                await navigator.share({
                    files: [arquivo],
                    text: texto
                });
                notificacao.className = 'text-success text-center fw-bold small mt-2';
                notificacao.innerText = "✓ Compartilhado com foto e texto!";
                return;
            }
        }

        // No PC (Chrome / Edge): copia imagem PNG + texto simultaneamente para colar (Ctrl+V) no WhatsApp
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
            const item = new ClipboardItem({
                'image/png': pngBlob,
                'text/plain': new Blob([texto], { type: 'text/plain' })
            });
            await navigator.clipboard.write([item]);
            notificacao.className = 'text-success text-center fw-bold small mt-2';
            notificacao.innerText = "✓ Foto + Texto copiados! Agora é só dar Ctrl+V no WhatsApp.";
        } else {
            throw new Error('ClipboardItem não suportado');
        }
    } catch (erro) {
        // Fallback caso o Google Drive bloqueie CORS ou o navegador não suporte
        await navigator.clipboard.writeText(texto);
        notificacao.className = 'text-warning text-center fw-bold small mt-2';
        notificacao.innerText = "⚠️ O navegador/Drive bloqueou a cópia direta da imagem — o texto já foi copiado!";
    } finally {
        btn.disabled = false;
        btn.innerHTML = htmlOriginalBtn;
    }
}
