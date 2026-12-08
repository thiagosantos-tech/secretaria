// ============================================================================
// MÓDULO SECRETARIA  (banco "eref" — mesmas coleções do antigo site)
// oficios · transferencias · atendimentos · protocolos · arquivos · impressoes
// ============================================================================
import * as store from '../store.js';
import { telaRegistros } from '../registros.js';
import { ESCOLA, TURMAS } from '../config.js';
import {
    esc, icone, cabecalho, indicadores, tabela, selo, carregando, vazio, delegar,
    fmtData, hoje, agoraHora, maisRecentes, normalizar, aviso, erroAoSalvar, erroUsuario,
    abrirFormulario, imprimirRelatorio, imprimirDocumento, textoPeriodo, filtrarPeriodo
} from '../ui.js';

const B = 'eref';
const SETOR = 'Secretaria Escolar';
const COLECOES = ['oficios', 'transferencias', 'atendimentos', 'protocolos', 'arquivos', 'impressoes'];
const STATUS_PROTOCOLO = ['Pendente', 'Em Andamento', 'Concluído', 'Arquivado'];
const TOM_STATUS = { 'Pendente': 'amarelo', 'Em Andamento': 'laranja', 'Concluído': 'verde', 'Arquivado': 'cinza' };
const MAX_PDF = 700 * 1024; // limite do Firestore: 1 MB por registro (PDF vira texto ~33% maior)

const carregarTudo = (recarregar = false) =>
    Promise.all(COLECOES.map(c => store.listar(B, c, { recarregar }))).then(r => Object.fromEntries(COLECOES.map((c, i) => [c, r[i]])));

const paginas = lista => lista.reduce((s, i) => s + (parseInt(i.quantidade, 10) || 0), 0);
const pendentes = protocolos => protocolos.filter(p => p.status === 'Pendente' || p.status === 'Em Andamento');

/** Só permite abrir links http(s) ou PDFs anexados — evita links maliciosos. */
function urlSegura(url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (/^data:application\/pdf;base64,/i.test(url)) return url;
    return '';
}

function abrirArquivo(item) {
    const url = urlSegura(item.url);
    if (!url) { aviso('Este registro não tem um link válido.', 'erro'); return; }
    if (url.startsWith('data:')) {
        // navegadores bloqueiam abrir "data:" direto em nova aba; convertemos para arquivo temporário
        const bin = atob(url.split(',')[1]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        window.open(blobUrl, '_blank');
        setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
    } else {
        window.open(url, '_blank', 'noopener');
    }
}

const lerArquivo = arquivo => new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = e => ok(e.target.result);
    r.onerror = falha;
    r.readAsDataURL(arquivo);
});

const relatorio = (titulo, colunas, linhas, extra = {}) =>
    imprimirRelatorio({ titulo, setor: SETOR, colunas, linhas, ...extra });

// ---------------------------------------------------------------------------
// Configuração das telas de registros
// ---------------------------------------------------------------------------
const telas = {
    oficios: {
        banco: B, colecao: 'oficios',
        titulo: 'Ofícios Emitidos', subtitulo: 'Registro e controle de ofícios da secretaria',
        botaoNovo: 'Novo Ofício', dicaBusca: 'Pesquisar por número, assunto ou destinatário...',
        campos: [
            { nome: 'numero', rotulo: 'Número do Ofício', dica: `Ex: 001/${new Date().getFullYear()}`, obrigatorio: true },
            { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, padrao: hoje() },
            { nome: 'assunto', rotulo: 'Assunto', obrigatorio: true, inteiro: true },
            { nome: 'destinatario', rotulo: 'Destinatário', dica: 'Ex: Gerência Regional de Educação', obrigatorio: true },
            { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Circular', 'Informativo', 'Solicitação', 'Convocação', 'Resposta'] },
            { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', inteiro: true }
        ],
        valoresIniciais: () => ({ data: hoje() }),
        filtros: [{ nome: 'tipo', rotulo: 'Todos os tipos', opcoes: ['Circular', 'Informativo', 'Solicitação', 'Convocação', 'Resposta'], testar: (i, v) => i.tipo === v }],
        ordenar: l => maisRecentes(l, 'data'),
        busca: o => `${o.numero} ${o.assunto} ${o.destinatario} ${o.tipo}`,
        colunas: [
            { titulo: 'Nº', valor: o => `<strong>${esc(o.numero)}</strong>` },
            { titulo: 'Assunto', valor: o => esc(o.assunto) },
            { titulo: 'Destinatário', valor: o => esc(o.destinatario) },
            { titulo: 'Tipo', valor: o => selo(o.tipo, 'azul') },
            { titulo: 'Data', valor: o => fmtData(o.data) }
        ],
        exportar: l => relatorio('Relatório de Ofícios Emitidos', ['Número', 'Assunto', 'Destinatário', 'Tipo', 'Data'],
            l.map(o => [o.numero, o.assunto, o.destinatario, o.tipo, fmtData(o.data)]))
    },

    transferencias: {
        banco: B, colecao: 'transferencias',
        titulo: 'Transferências', subtitulo: 'Entradas e saídas de alunos por transferência',
        botaoNovo: 'Nova Transferência', dicaBusca: 'Pesquisar por aluno, turma ou escola...',
        campos: [
            { nome: 'aluno', rotulo: 'Nome do Aluno', obrigatorio: true, inteiro: true },
            { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: [
                { valor: 'Saída', texto: 'Saída (para outra escola)' }, { valor: 'Entrada', texto: 'Entrada (vindo de outra escola)' }] },
            { nome: 'turma', rotulo: 'Turma / Ano', dica: 'Ex: 7º Ano A', obrigatorio: true, lista: 'dl-turmas' },
            { nome: 'escola', rotulo: 'Escola de Origem/Destino', obrigatorio: true },
            { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
            { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', inteiro: true }
        ],
        valoresIniciais: () => ({ data: hoje() }),
        filtros: [{ nome: 'tipo', rotulo: 'Entradas e saídas', opcoes: ['Entrada', 'Saída'], testar: (i, v) => i.tipo === v }],
        ordenar: l => maisRecentes(l, 'data'),
        busca: t => `${t.aluno} ${t.turma} ${t.escola} ${t.tipo}`,
        colunas: [
            { titulo: 'Aluno', valor: t => `<strong>${esc(t.aluno)}</strong>` },
            { titulo: 'Tipo', valor: t => selo(t.tipo, t.tipo === 'Entrada' ? 'verde' : 'laranja') },
            { titulo: 'Turma', valor: t => esc(t.turma) },
            { titulo: 'Escola', valor: t => esc(t.escola) },
            { titulo: 'Data', valor: t => fmtData(t.data) }
        ],
        exportar: l => relatorio('Relatório de Transferências', ['Aluno', 'Tipo', 'Turma', 'Escola', 'Data'],
            l.map(t => [t.aluno, t.tipo, t.turma, t.escola, fmtData(t.data)]))
    },

    atendimento: {
        banco: B, colecao: 'atendimentos',
        titulo: 'Atendimento', subtitulo: 'Registro de atendimentos realizados na secretaria',
        botaoNovo: 'Novo Atendimento', dicaBusca: 'Pesquisar por nome ou motivo...',
        campos: [
            { nome: 'nome', rotulo: 'Nome do Atendido', obrigatorio: true },
            { nome: 'tipo', rotulo: 'Tipo de Atendimento', tipo: 'select', opcoes: [
                { valor: 'Responsável', texto: 'Responsável / Pai' }, 'Aluno', 'Professor', 'Externo', 'Outros'] },
            { nome: 'horario', rotulo: 'Horário', tipo: 'time', obrigatorio: true },
            { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
            { nome: 'descricao', rotulo: 'Motivo / Descrição', tipo: 'textarea', obrigatorio: true, inteiro: true }
        ],
        valoresIniciais: () => ({ data: hoje(), horario: agoraHora() }),
        filtros: [{ nome: 'tipo', rotulo: 'Todos os tipos', opcoes: ['Responsável', 'Aluno', 'Professor', 'Externo', 'Outros'], testar: (i, v) => i.tipo === v }],
        ordenar: l => maisRecentes(l, 'data'),
        busca: a => `${a.nome} ${a.descricao} ${a.tipo}`,
        colunas: [
            { titulo: 'Nome', valor: a => `<strong>${esc(a.nome)}</strong>` },
            { titulo: 'Tipo', valor: a => selo(a.tipo, 'azul') },
            { titulo: 'Motivo', valor: a => esc(a.descricao) },
            { titulo: 'Data', valor: a => `${fmtData(a.data)}${a.horario ? ` · ${esc(a.horario)}` : ''}` }
        ],
        exportar: l => relatorio('Relatório de Atendimentos', ['Nome', 'Tipo', 'Motivo', 'Horário', 'Data'],
            l.map(a => [a.nome, a.tipo, a.descricao, a.horario, fmtData(a.data)]))
    },

    protocolo: {
        banco: B, colecao: 'protocolos',
        titulo: 'Protocolo', subtitulo: 'Controle de documentos protocolados na secretaria',
        botaoNovo: 'Novo Protocolo', botaoSalvar: 'Protocolar', dicaBusca: 'Pesquisar por número, documento ou solicitante...',
        campos: [
            { nome: 'tipoDoc', rotulo: 'Tipo de Documento', tipo: 'select', opcoes: ['Requerimento', 'Declaração', 'Histórico Escolar', 'Atestado de Matrícula', 'Ofício', 'Carta', 'Outros'] },
            { nome: 'solicitante', rotulo: 'Solicitante', obrigatorio: true },
            { nome: 'status', rotulo: 'Status', tipo: 'select', opcoes: STATUS_PROTOCOLO },
            { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
            { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', inteiro: true }
        ],
        valoresIniciais: () => ({ data: hoje() }),
        // número sequencial a partir do maior já usado (o antigo contava a lista e repetia números após exclusões)
        preparar: (dados, form, lista) => {
            const maior = lista.reduce((m, p) => Math.max(m, parseInt(String(p.numero || '').replace(/\D/g, ''), 10) || 0), 0);
            return { ...dados, numero: `PRT-${String(maior + 1).padStart(4, '0')}` };
        },
        textoSalvo: 'Documento protocolado.',
        filtros: [{ nome: 'status', rotulo: 'Todos os status', opcoes: STATUS_PROTOCOLO, testar: (i, v) => i.status === v }],
        ordenar: l => maisRecentes(l, 'data'),
        busca: p => `${p.numero} ${p.tipoDoc} ${p.solicitante} ${p.descricao} ${p.status}`,
        colunas: [
            { titulo: 'Nº Protocolo', valor: p => `<strong class="mono">${esc(p.numero)}</strong>` },
            { titulo: 'Documento', valor: p => esc(p.tipoDoc) },
            { titulo: 'Solicitante', valor: p => esc(p.solicitante) },
            { titulo: 'Data', valor: p => fmtData(p.data) },
            { titulo: 'Status', valor: p => `<select class="select-mini tom-${TOM_STATUS[p.status] || 'cinza'}" data-item-campo="status" data-id="${esc(p.id)}" aria-label="Status">
                ${STATUS_PROTOCOLO.map(s => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select>` }
        ],
        aoMudarItem: async (item, campo, valor, el) => {
            try {
                await store.atualizar(B, 'protocolos', item.id, { [campo]: valor });
                el.className = `select-mini tom-${TOM_STATUS[valor] || 'cinza'}`;
                aviso(`Protocolo ${item.numero}: ${valor}.`);
            } catch (err) { erroAoSalvar(err); }
        },
        exportar: l => relatorio('Relatório de Protocolos', ['Nº Protocolo', 'Documento', 'Solicitante', 'Status', 'Data'],
            l.map(p => [p.numero, p.tipoDoc, p.solicitante, p.status, fmtData(p.data)]))
    },

    arquivo: {
        banco: B, colecao: 'arquivos',
        titulo: 'Arquivo Digital', subtitulo: 'Repositório de documentos digitais da secretaria',
        botaoNovo: 'Novo Arquivo', botaoSalvar: 'Cadastrar', dicaBusca: 'Pesquisar por nome ou categoria...',
        campos: [
            { nome: 'nome', rotulo: 'Nome do Documento', dica: 'Ex: Ata de Reunião Pedagógica - Março', obrigatorio: true, inteiro: true },
            { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: ['Histórico Escolar', { valor: 'Ata', texto: 'Ata de Reunião' }, 'Plano de Aula', 'Relatório', 'Correspondência', 'Ficha do Aluno', 'Outros'] },
            { nome: 'ano', rotulo: 'Ano de Referência', tipo: 'number', min: 2000, max: 2099, obrigatorio: true },
            { nome: 'url', rotulo: 'Link do documento (Google Drive etc.)', tipo: 'url', dica: 'https://drive.google.com/...', inteiro: true },
            { nome: 'pdf', rotulo: 'Ou anexar PDF', tipo: 'file', aceitar: '.pdf,application/pdf', inteiro: true,
                ajuda: 'Máximo de 700 KB. Para arquivos maiores, use um link do Google Drive.' },
            { nome: 'obs', rotulo: 'Observações', tipo: 'textarea', inteiro: true }
        ],
        valoresIniciais: () => ({ ano: new Date().getFullYear() }),
        preparar: async (dados, form) => {
            const arquivo = form.elements.pdf.files[0];
            let url = dados.url;
            if (arquivo) {
                if (arquivo.size > MAX_PDF) throw erroUsuario(`O PDF tem ${(arquivo.size / 1024).toFixed(0)} KB. O máximo é 700 KB — use um link do Google Drive.`);
                url = await lerArquivo(arquivo);
            } else if (url && !urlSegura(url)) {
                throw erroUsuario('O link precisa começar com http:// ou https://');
            }
            return { nome: dados.nome, categoria: dados.categoria, ano: String(dados.ano ?? ''), url, obs: dados.obs,
                tipo_arquivo: arquivo ? 'pdf' : 'link', cadastrado: hoje() };
        },
        filtros: [{ nome: 'categoria', rotulo: 'Todas as categorias', opcoes: ['Histórico Escolar', 'Ata', 'Plano de Aula', 'Relatório', 'Correspondência', 'Ficha do Aluno', 'Outros'], testar: (i, v) => i.categoria === v }],
        ordenar: l => maisRecentes(l, 'cadastrado'),
        busca: a => `${a.nome} ${a.categoria} ${a.ano} ${a.obs}`,
        colunas: [
            { titulo: 'Documento', valor: a => `<strong>${esc(a.nome)}</strong>${a.obs ? `<div class="sub">${esc(a.obs)}</div>` : ''}` },
            { titulo: 'Categoria', valor: a => selo(a.categoria, 'azul') },
            { titulo: 'Ano', valor: a => esc(a.ano) },
            { titulo: 'Tipo', valor: a => (a.tipo_arquivo === 'pdf' ? '📄 PDF' : '🔗 Link') },
            { titulo: 'Cadastro', valor: a => fmtData(a.cadastrado) }
        ],
        acoesLinha: a => urlSegura(a.url)
            ? `<button type="button" class="btn btn-claro btn-mini" data-item-acao="abrir" data-id="${esc(a.id)}">${icone(a.tipo_arquivo === 'pdf' ? 'file' : 'link', 14)} Abrir</button>` : '',
        acoes: { abrir: item => abrirArquivo(item) }
    },

    impressoes: {
        banco: B, colecao: 'impressoes',
        titulo: 'Controle de Impressões', subtitulo: 'Registro de impressões realizadas na secretaria',
        botaoNovo: 'Registrar Impressão', botaoSalvar: 'Registrar', dicaBusca: 'Pesquisar por responsável ou finalidade...',
        campos: [
            { nome: 'usuario', rotulo: 'Responsável', obrigatorio: true },
            { nome: 'quantidade', rotulo: 'Quantidade de Páginas', tipo: 'number', min: 1, obrigatorio: true },
            { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Preto e Branco', 'Colorido'] },
            { nome: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
            { nome: 'descricao', rotulo: 'Descrição / Finalidade', dica: 'Ex: Avaliações do 8º Ano B', obrigatorio: true, inteiro: true }
        ],
        valoresIniciais: () => ({ data: hoje() }),
        filtros: [{ nome: 'tipo', rotulo: 'Todos os tipos', opcoes: ['Preto e Branco', 'Colorido'], testar: (i, v) => i.tipo === v }],
        ordenar: l => maisRecentes(l, 'data'),
        busca: i => `${i.usuario} ${i.descricao} ${i.tipo}`,
        resumo: itens => `<p class="nota">Total nesta lista: <strong>${paginas(itens)}</strong> página(s).</p>`,
        colunas: [
            { titulo: 'Responsável', valor: i => `<strong>${esc(i.usuario)}</strong>` },
            { titulo: 'Finalidade', valor: i => esc(i.descricao) },
            { titulo: 'Tipo', valor: i => selo(i.tipo, i.tipo === 'Colorido' ? 'laranja' : 'cinza') },
            { titulo: 'Páginas', classe: 'num', valor: i => `<strong>${esc(i.quantidade)}</strong>` },
            { titulo: 'Data', valor: i => fmtData(i.data) }
        ],
        exportar: l => relatorio('Relatório de Controle de Impressões', ['Responsável', 'Finalidade', 'Tipo', 'Páginas', 'Data'],
            l.map(i => [i.usuario, i.descricao, i.tipo, i.quantidade, fmtData(i.data)]),
            { totalLinha: ['TOTAL DE PÁGINAS', '', '', String(paginas(l)), ''] })
    }
};

// ---------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------
async function painel(el) {
    el.innerHTML = carregando();
    const d = await carregarTudo(true);
    const recentes = maisRecentes([
        ...d.oficios.map(o => ({ tipo: 'Ofício', tom: 'azul', desc: `${o.numero || ''} — ${o.assunto || ''}`, data: o.data, status: o.tipo, createdAt: o.createdAt })),
        ...d.transferencias.map(t => ({ tipo: 'Transferência', tom: 'amarelo', desc: t.aluno, data: t.data, status: t.tipo, createdAt: t.createdAt })),
        ...d.atendimentos.map(a => ({ tipo: 'Atendimento', tom: 'verde', desc: a.nome, data: a.data, status: a.tipo, createdAt: a.createdAt })),
        ...d.protocolos.map(p => ({ tipo: 'Protocolo', tom: 'laranja', desc: `${p.numero || ''} — ${p.solicitante || ''}`, data: p.data, status: p.status, createdAt: p.createdAt })),
        ...d.impressoes.map(i => ({ tipo: 'Impressão', tom: 'cinza', desc: i.descricao, data: i.data, status: `${i.quantidade} pág.`, createdAt: i.createdAt }))
    ], 'data').slice(0, 10);

    el.innerHTML = `
        ${cabecalho('Painel da Secretaria', new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }))}
        ${indicadores([
            { rotulo: 'Ofícios emitidos', valor: d.oficios.length, icone: 'filetext', tom: 'azul', rota: '/secretaria/oficios' },
            { rotulo: 'Transferências', valor: d.transferencias.length, icone: 'repeat', tom: 'amarelo', rota: '/secretaria/transferencias' },
            { rotulo: 'Atendimentos', valor: d.atendimentos.length, icone: 'users', tom: 'verde', rota: '/secretaria/atendimento' },
            { rotulo: 'Protocolos em aberto', valor: pendentes(d.protocolos).length, icone: 'clipboard', tom: 'laranja', rota: '/secretaria/protocolo', detalhe: `${d.protocolos.length} no total` },
            { rotulo: 'Páginas impressas', valor: paginas(d.impressoes), icone: 'printer', tom: 'cinza', rota: '/secretaria/impressoes' }
        ])}
        <h2 class="secao-titulo">Atividade recente</h2>
        ${tabela([
            { titulo: 'Tipo', valor: r => selo(r.tipo, r.tom) },
            { titulo: 'Descrição', valor: r => `<strong>${esc(r.desc)}</strong>` },
            { titulo: 'Data', valor: r => fmtData(r.data) },
            { titulo: 'Situação', valor: r => selo(r.status || '—', 'cinza') }
        ], recentes, 'Nenhuma atividade ainda. Comece registrando dados nos módulos.')}`;
}

// ---------------------------------------------------------------------------
// Documentos (modelos para imprimir)
// ---------------------------------------------------------------------------
const MODELOS = [
    { nome: 'Declaração de Matrícula', icone: '📋', desc: 'Comprovante oficial de matrícula',
        texto: d => `<p>Declaramos, para os devidos fins, que <strong>${esc(d.nome)}</strong> encontra-se regularmente matriculado(a) nesta Unidade de Ensino${d.turma ? `, no <strong>${esc(d.turma)}</strong>` : ''}, no ano letivo de <strong>${esc(d.ano)}</strong>.</p>` },
    { nome: 'Atestado de Frequência', icone: '✅', desc: 'Frequência do aluno',
        texto: d => `<p>Atestamos, para os devidos fins, que <strong>${esc(d.nome)}</strong>${d.turma ? `, aluno(a) do <strong>${esc(d.turma)}</strong>,` : ''} frequenta regularmente as aulas nesta Unidade de Ensino no ano letivo de <strong>${esc(d.ano)}</strong>.</p>` },
    { nome: 'Declaração de Transferência', icone: '🔄', desc: 'Transferência para outra escola',
        texto: d => `<p>Declaramos, para os devidos fins, que <strong>${esc(d.nome)}</strong>${d.turma ? `, aluno(a) do <strong>${esc(d.turma)}</strong>,` : ''} solicitou transferência desta Unidade de Ensino no ano letivo de <strong>${esc(d.ano)}</strong>, estando a documentação escolar em fase de expedição.</p>` },
    { nome: 'Autorização de Saída', icone: '🚌', desc: 'Saída de aluno',
        texto: d => `<p>Autorizamos a saída do(a) aluno(a) <strong>${esc(d.nome)}</strong>${d.turma ? `, do <strong>${esc(d.turma)}</strong>,` : ''} das dependências desta Unidade de Ensino na data de hoje.</p><p>Responsável: ________________________________________</p><p>Horário de saída: ____:____</p>` },
    { nome: 'Requerimento', icone: '📮', desc: 'Solicitação formal',
        texto: d => `<p>Eu, <strong>${esc(d.nome)}</strong>, venho por meio deste requerer à Direção da ${esc(ESCOLA.nome)}:</p><p>__________________________________________________________________</p><p>__________________________________________________________________</p><p>Nestes termos, peço deferimento.</p>` },
    { nome: 'Ofício Padrão', icone: '📄', desc: 'Comunicação oficial',
        texto: d => `<p>A(o) <strong>${esc(d.nome)}</strong>,</p><p>Assunto: __________________________________________________</p><p>__________________________________________________________________</p><p>__________________________________________________________________</p><p>Atenciosamente,</p>` },
    { nome: 'Ata de Reunião', icone: '🗒️', desc: 'Registro de reuniões',
        texto: d => `<p>Aos ____ dias do mês de ______________ de ${esc(d.ano)}, reuniram-se na ${esc(ESCOLA.nome)} ${d.nome ? `<strong>${esc(d.nome)}</strong>` : '________________________'} para tratar dos seguintes assuntos:</p>${'<p>__________________________________________________________________</p>'.repeat(6)}<p>Nada mais havendo a tratar, lavrou-se a presente ata, que vai assinada pelos presentes.</p>` },
    { nome: 'Declaração Geral', icone: '📝', desc: 'Texto livre',
        texto: d => `<p>Declaramos, para os devidos fins, que ${d.nome ? `<strong>${esc(d.nome)}</strong>` : '________________________'} ${d.turma ? `(${esc(d.turma)}) ` : ''}______________________________________________.</p>` }
];

function documentos(el) {
    el.innerHTML = `${cabecalho('Documentos', 'Modelos de documentos escolares prontos para imprimir')}
        <div class="grade-modelos">${MODELOS.map((m, i) => `
            <button type="button" class="modelo" data-modelo="${i}">
                <span class="modelo-icone">${m.icone}</span><strong>${esc(m.nome)}</strong><small>${esc(m.desc)}</small>
            </button>`).join('')}</div>`;
    delegar(el, 'click', '[data-modelo]', (e, b) => {
        const m = MODELOS[Number(b.dataset.modelo)];
        abrirFormulario({
            titulo: m.nome, botao: 'Gerar e imprimir',
            campos: [
                { nome: 'nome', rotulo: m.nome === 'Ofício Padrão' ? 'Destinatário' : 'Nome do aluno / interessado', obrigatorio: !['Ata de Reunião', 'Declaração Geral'].includes(m.nome), inteiro: true },
                { nome: 'turma', rotulo: 'Turma', tipo: 'select', opcoes: [{ valor: '', texto: '—' }, ...TURMAS.map(t => t.nome)] },
                { nome: 'ano', rotulo: 'Ano letivo', tipo: 'number', obrigatorio: true }
            ],
            valores: { ano: new Date().getFullYear() },
            aoSalvar: async dados => {
                const dataExtenso = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
                imprimirDocumento({
                    titulo: m.nome, setor: SETOR,
                    corpoHTML: `${m.texto(dados)}<p>Este documento é válido somente com assinatura e carimbo da direção escolar.</p><p style="text-align:right;margin-top:24px">${esc(ESCOLA.local)}, ${esc(dataExtenso)}.</p>`
                });
            }
        });
    });
}

// ---------------------------------------------------------------------------
// Relatórios
// ---------------------------------------------------------------------------
async function relatorios(el) {
    el.innerHTML = carregando();
    const d = await carregarTudo(true);
    el.innerHTML = `${cabecalho('Relatórios', 'Gere relatórios em PDF (use "Salvar como PDF" na janela de impressão)')}
        <div class="cartao filtro-periodo">
            <label>Data início <input type="date" data-inicio></label>
            <label>Data fim <input type="date" data-fim></label>
            <button type="button" class="btn btn-claro" data-limpar>Limpar período</button>
        </div>
        <div class="grade-relatorios" data-cartoes></div>`;

    const periodo = () => [el.querySelector('[data-inicio]').value, el.querySelector('[data-fim]').value];
    const dados = () => {
        const [ini, fim] = periodo();
        return {
            oficios: filtrarPeriodo(d.oficios, 'data', ini, fim),
            impressoes: filtrarPeriodo(d.impressoes, 'data', ini, fim),
            transferencias: filtrarPeriodo(d.transferencias, 'data', ini, fim),
            atendimentos: filtrarPeriodo(d.atendimentos, 'data', ini, fim),
            protocolos: filtrarPeriodo(d.protocolos, 'data', ini, fim)
        };
    };
    const cartoes = [
        { id: 'oficios', titulo: 'Ofícios Emitidos', icone: 'filetext', unidade: 'registros', n: x => x.oficios.length },
        { id: 'impressoes', titulo: 'Impressões', icone: 'printer', unidade: 'páginas', n: x => paginas(x.impressoes) },
        { id: 'transferencias', titulo: 'Transferências', icone: 'repeat', unidade: 'registros', n: x => x.transferencias.length },
        { id: 'atendimento', titulo: 'Atendimentos', icone: 'users', unidade: 'registros', n: x => x.atendimentos.length },
        { id: 'protocolo', titulo: 'Protocolos', icone: 'clipboard', unidade: 'registros', n: x => x.protocolos.length },
        { id: 'todos', titulo: 'Relatório Completo', icone: 'chart', unidade: 'registros', destaque: true,
            n: x => x.oficios.length + x.impressoes.length + x.transferencias.length + x.atendimentos.length + x.protocolos.length }
    ];
    const desenhar = () => {
        const x = dados();
        el.querySelector('[data-cartoes]').innerHTML = cartoes.map(c => `
            <div class="cartao relatorio ${c.destaque ? 'destaque' : ''}">
                <div class="relatorio-topo">${icone(c.icone, 20)}<h3>${esc(c.titulo)}</h3></div>
                <div class="relatorio-numero">${c.n(x)}</div><small>${esc(c.unidade)}</small>
                <button type="button" class="btn ${c.destaque ? 'btn-amarelo' : 'btn-primario'}" data-gerar="${c.id}">${icone('printer', 16)} Gerar PDF</button>
            </div>`).join('');
    };
    el.addEventListener('change', e => { if (e.target.matches('[data-inicio],[data-fim]')) desenhar(); });
    delegar(el, 'click', '[data-limpar]', () => { el.querySelector('[data-inicio]').value = ''; el.querySelector('[data-fim]').value = ''; desenhar(); });
    delegar(el, 'click', '[data-gerar]', (e, b) => {
        const x = dados();
        const p = { periodo: textoPeriodo(...periodo()) };
        const id = b.dataset.gerar;
        if (id === 'oficios') relatorio('Relatório de Ofícios Emitidos', ['Número', 'Assunto', 'Destinatário', 'Tipo', 'Data'],
            maisRecentes(x.oficios, 'data').map(o => [o.numero, o.assunto, o.destinatario, o.tipo, fmtData(o.data)]), p);
        else if (id === 'impressoes') relatorio('Relatório de Controle de Impressões', ['Responsável', 'Finalidade', 'Tipo', 'Páginas', 'Data'],
            maisRecentes(x.impressoes, 'data').map(i => [i.usuario, i.descricao, i.tipo, i.quantidade, fmtData(i.data)]),
            { ...p, totalLinha: ['TOTAL DE PÁGINAS', '', '', String(paginas(x.impressoes)), ''] });
        else if (id === 'transferencias') relatorio('Relatório de Transferências', ['Aluno', 'Tipo', 'Turma', 'Escola', 'Data'],
            maisRecentes(x.transferencias, 'data').map(t => [t.aluno, t.tipo, t.turma, t.escola, fmtData(t.data)]), p);
        else if (id === 'atendimento') relatorio('Relatório de Atendimentos', ['Nome', 'Tipo', 'Motivo', 'Horário', 'Data'],
            maisRecentes(x.atendimentos, 'data').map(a => [a.nome, a.tipo, a.descricao, a.horario, fmtData(a.data)]), p);
        else if (id === 'protocolo') relatorio('Relatório de Protocolos', ['Nº Protocolo', 'Documento', 'Solicitante', 'Status', 'Data'],
            maisRecentes(x.protocolos, 'data').map(r => [r.numero, r.tipoDoc, r.solicitante, r.status, fmtData(r.data)]), p);
        else relatorio('Relatório Completo da Secretaria', ['Módulo', 'Campo 1', 'Campo 2', 'Campo 3', 'Campo 4', 'Data'], maisRecentes([
            ...x.oficios.map(o => ({ m: 'Ofício', c: [o.numero, o.assunto, o.destinatario, o.tipo], data: o.data })),
            ...x.impressoes.map(i => ({ m: 'Impressão', c: [i.usuario, i.descricao, i.tipo, `${i.quantidade} pág.`], data: i.data })),
            ...x.transferencias.map(t => ({ m: 'Transferência', c: [t.aluno, t.tipo, t.turma, t.escola], data: t.data })),
            ...x.atendimentos.map(a => ({ m: 'Atendimento', c: [a.nome, a.tipo, a.descricao, a.horario], data: a.data })),
            ...x.protocolos.map(r => ({ m: 'Protocolo', c: [r.numero, r.tipoDoc, r.solicitante, r.status], data: r.data }))
        ], 'data').map(r => [r.m, ...r.c, fmtData(r.data)]), p);
    });
    desenhar();
}

// ---------------------------------------------------------------------------
// Definição do módulo
// ---------------------------------------------------------------------------
export default {
    id: 'secretaria',
    secoes: [
        { id: 'painel', nome: 'Painel', icone: 'grid' },
        { id: 'oficios', nome: 'Ofícios Emitidos', icone: 'filetext' },
        { id: 'transferencias', nome: 'Transferências', icone: 'repeat' },
        { id: 'atendimento', nome: 'Atendimento', icone: 'users' },
        { id: 'protocolo', nome: 'Protocolo', icone: 'clipboard' },
        { id: 'arquivo', nome: 'Arquivo Digital', icone: 'folder' },
        { id: 'impressoes', nome: 'Impressões', icone: 'printer' },
        { id: 'documentos', nome: 'Documentos', icone: 'file' },
        { id: 'relatorios', nome: 'Relatórios', icone: 'chart' }
    ],

    async render(secao, el, ctx) {
        if (secao === 'painel') return painel(el);
        if (secao === 'documentos') return documentos(el);
        if (secao === 'relatorios') return relatorios(el);
        if (telas[secao]) return telaRegistros(el, ctx, telas[secao]);
        el.innerHTML = vazio('Seção não encontrada.');
    },

    async resumo() {
        const d = await carregarTudo();
        const abertos = pendentes(d.protocolos).length;
        return {
            indicadores: [
                { rotulo: 'Ofícios', valor: d.oficios.length, icone: 'filetext', tom: 'azul', rota: '/secretaria/oficios' },
                { rotulo: 'Protocolos em aberto', valor: abertos, icone: 'clipboard', tom: 'laranja', rota: '/secretaria/protocolo' },
                { rotulo: 'Atendimentos hoje', valor: d.atendimentos.filter(a => a.data === hoje()).length, icone: 'users', tom: 'verde', rota: '/secretaria/atendimento' }
            ],
            alertas: abertos ? [{ texto: `${abertos} protocolo(s) aguardando conclusão`, rota: '/secretaria/protocolo', tom: 'laranja' }] : []
        };
    },

    async buscar(q) {
        const d = await carregarTudo();
        const t = normalizar(q);
        const achar = (lista, texto) => lista.filter(i => normalizar(texto(i)).includes(t));
        return [
            ...achar(d.oficios, o => `${o.numero} ${o.assunto} ${o.destinatario}`).map(o => ({ titulo: `Ofício ${o.numero}`, detalhe: o.assunto, rota: '/secretaria/oficios' })),
            ...achar(d.protocolos, p => `${p.numero} ${p.solicitante} ${p.tipoDoc}`).map(p => ({ titulo: `${p.numero} · ${p.solicitante}`, detalhe: `${p.tipoDoc} — ${p.status}`, rota: '/secretaria/protocolo' })),
            ...achar(d.transferencias, x => `${x.aluno} ${x.escola}`).map(x => ({ titulo: x.aluno, detalhe: `Transferência (${x.tipo}) — ${x.escola}`, rota: '/secretaria/transferencias' })),
            ...achar(d.atendimentos, a => `${a.nome} ${a.descricao}`).map(a => ({ titulo: a.nome, detalhe: `Atendimento em ${fmtData(a.data)}`, rota: '/secretaria/atendimento' })),
            ...achar(d.arquivos, a => `${a.nome} ${a.categoria}`).map(a => ({ titulo: a.nome, detalhe: `Arquivo digital — ${a.categoria}`, rota: '/secretaria/arquivo' }))
        ];
    }
};
