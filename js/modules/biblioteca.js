// ============================================================================
// MÓDULO BIBLIOTECA  (banco "eref" — mesmas coleções do antigo site)
// books · students · loans
// ============================================================================
import * as store from '../store.js';
import { telaRegistros } from '../registros.js';
import { TURMAS, codigoTurma } from '../config.js';
import {
    esc, icone, cabecalho, indicadores, selo, carregando, vazio, delegar, tabela,
    fmtData, hoje, somarDias, diasEntre, maisRecentes, normalizar,
    abrirFormulario, aviso, erroAoSalvar, confirmar, imprimirRelatorio, textoPeriodo, filtrarPeriodo
} from '../ui.js';

const B = 'eref';
const SETOR = 'Biblioteca Escolar';
const PRAZO_PADRAO = 14;
const OPCOES_TURMA = TURMAS.map(t => t.nome);
const TURNOS = ['Manhã', 'Tarde', 'Integral'];

const carregarTudo = (recarregar = false) =>
    Promise.all(['books', 'students', 'loans'].map(c => store.listar(B, c, { recarregar })))
        .then(([books, students, loans]) => ({ books, students, loans }));

const ativos = loans => loans.filter(l => l.status === 'active');
const atrasado = l => l.status === 'active' && l.dueDate && l.dueDate < hoje();
const diasAtraso = l => diasEntre(l.dueDate, hoje());
const qtd = b => Number(b.qty) || 1;
const disp = b => Number(b.available ?? qtd(b)) || 0;
const porCodigo = l => [...l].sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true }));
const porNome = l => [...l].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
const relatorio = (titulo, colunas, linhas, extra = {}) => imprimirRelatorio({ titulo, setor: SETOR, colunas, linhas, ...extra });

function situacao(l) {
    if (l.status === 'returned') return selo('Devolvido', 'verde');
    if (atrasado(l)) return selo(`Atrasado ${diasAtraso(l)}d`, 'vermelho');
    return selo('Ativo', 'azul');
}

// ---------------------------------------------------------------------------
// Devolução (usada em Histórico e Pendências)
// ---------------------------------------------------------------------------
async function devolver(loan) {
    await store.atualizar(B, 'loans', loan.id, { status: 'returned', returnDate: hoje() });
    if (loan.bookId) {
        const book = (await store.listar(B, 'books')).find(b => b.id === loan.bookId);
        if (book) await store.atualizar(B, 'books', book.id, { available: Math.min(qtd(book), disp(book) + 1) });
    }
}

// ---------------------------------------------------------------------------
// Acervo
// ---------------------------------------------------------------------------
const CAMPOS_LIVRO = [
    { nome: 'title', rotulo: 'Título', dica: 'Ex: O Pequeno Príncipe', obrigatorio: true, inteiro: true },
    { nome: 'author', rotulo: 'Autor', obrigatorio: true },
    { nome: 'code', rotulo: 'Código / Tombo', dica: 'LIV-001', obrigatorio: true },
    { nome: 'category', rotulo: 'Categoria', dica: 'Paradidático, Literatura...', lista: 'dl-categorias' },
    { nome: 'qty', rotulo: 'Qtd. de exemplares', tipo: 'number', min: 1, obrigatorio: true }
];

function editarLivro(book, redesenhar) {
    abrirFormulario({
        titulo: 'Editar Livro', botao: 'Salvar alterações',
        campos: [...CAMPOS_LIVRO.map(c => c.nome === 'qty' ? { ...c, rotulo: 'Qtd. total de exemplares' } : c),
            { nome: 'available', rotulo: 'Qtd. disponível', tipo: 'number', min: 0 }],
        valores: { ...book, qty: qtd(book), available: disp(book) },
        aoSalvar: async d => {
            const total = Math.max(1, d.qty || 1);
            await store.atualizar(B, 'books', book.id, {
                title: d.title, author: d.author, code: d.code, category: d.category || 'Geral',
                qty: total, available: Math.min(d.available ?? total, total)
            });
            aviso('Livro atualizado.');
            redesenhar();
        }
    });
}

const telaAcervo = {
    banco: B, colecao: 'books',
    titulo: 'Acervo Escolar', subtitulo: 'Livros e paradidáticos cadastrados',
    botaoNovo: 'Cadastrar Livro', tituloForm: 'Cadastro de Obra', botaoSalvar: 'Cadastrar',
    dicaBusca: 'Pesquisar por título, autor ou código...',
    campos: CAMPOS_LIVRO,
    valoresIniciais: () => ({ qty: 1 }),
    preparar: d => ({ title: d.title, author: d.author, code: d.code, category: d.category || 'Geral', qty: d.qty || 1, available: d.qty || 1 }),
    textoSalvo: 'Livro cadastrado.',
    filtros: [{ nome: 'disp', rotulo: 'Todos', opcoes: [{ valor: 's', texto: 'Disponíveis' }, { valor: 'n', texto: 'Esgotados' }], testar: (b, v) => (v === 's') === (disp(b) > 0) }],
    ordenar: porCodigo,
    busca: b => `${b.title} ${b.author} ${b.code} ${b.category}`,
    textoRemover: 'Excluir este livro do acervo?',
    colunas: [
        { titulo: 'Título / Autor', valor: b => `<strong>${esc(b.title)}</strong><div class="sub">${esc(b.author || '—')}</div>` },
        { titulo: 'Código', valor: b => `<span class="mono etiqueta">${esc(b.code)}</span>` },
        { titulo: 'Categoria', valor: b => selo(b.category || 'Geral', 'azul') },
        { titulo: 'Exemplares', classe: 'num', valor: b => `${disp(b)} / ${qtd(b)}` },
        { titulo: 'Situação', valor: b => selo(disp(b) > 0 ? 'Disponível' : 'Esgotado', disp(b) > 0 ? 'verde' : 'vermelho') }
    ],
    acoesLinha: b => `<button type="button" class="btn-icone" data-item-acao="editar" data-id="${esc(b.id)}" title="Editar" aria-label="Editar">${icone('edit', 16)}</button>`,
    acoes: { editar: (b, { redesenhar }) => editarLivro(b, redesenhar) },
    exportar: l => relatorio('Acervo da Biblioteca', ['Código', 'Título', 'Autor', 'Categoria', 'Disponíveis', 'Total'],
        l.map(b => [b.code, b.title, b.author, b.category, disp(b), qtd(b)]))
};

// ---------------------------------------------------------------------------
// Alunos da biblioteca
// ---------------------------------------------------------------------------
function telaAlunos(loans) {
    const ativosDe = s => loans.filter(l => l.studentId === s.id && l.status === 'active').length;
    return {
        banco: B, colecao: 'students',
        titulo: 'Alunos Leitores', subtitulo: 'Cadastro de alunos para empréstimos',
        botaoNovo: 'Novo Aluno', tituloForm: 'Cadastro de Aluno', botaoSalvar: 'Cadastrar', dicaBusca: 'Pesquisar aluno...',
        campos: [
            { nome: 'name', rotulo: 'Nome Completo', obrigatorio: true, inteiro: true },
            { nome: 'grade', rotulo: 'Turma', tipo: 'select', obrigatorio: true, opcoes: [{ valor: '', texto: 'Selecione...' }, ...OPCOES_TURMA] },
            { nome: 'shift', rotulo: 'Turno', tipo: 'select', opcoes: TURNOS }
        ],
        filtros: [{ nome: 'turma', rotulo: 'Todas as turmas', opcoes: OPCOES_TURMA, testar: (s, v) => s.grade === v }],
        ordenar: porNome,
        busca: s => `${s.name} ${s.grade}`,
        textoRemover: 'Remover este aluno? O histórico de empréstimos continua guardado.',
        colunas: [
            { titulo: 'Nome', valor: s => `<strong>${esc(s.name)}</strong>` },
            { titulo: 'Turma', valor: s => selo(s.grade || '—', 'azul') },
            { titulo: 'Turno', valor: s => esc(s.shift || '—') },
            { titulo: 'Empréstimos ativos', classe: 'num', valor: s => { const n = ativosDe(s); return selo(String(n), n ? 'vermelho' : 'verde'); } }
        ],
        exportar: l => relatorio('Alunos Leitores', ['Nome', 'Turma', 'Turno', 'Empréstimos ativos'], l.map(s => [s.name, s.grade, s.shift, ativosDe(s)]))
    };
}

// ---------------------------------------------------------------------------
// Novo empréstimo
// ---------------------------------------------------------------------------
async function telaEmprestimo(el, ctx) {
    el.innerHTML = carregando();
    const { books, students } = await carregarTudo(true);
    let aluno = null;

    el.innerHTML = `${cabecalho('Novo Empréstimo', 'Protocolo de saída de livro')}
        <form class="cartao formulario-pagina" novalidate>
            <div class="form-grade tres">
                <div class="campo">
                    <label for="emp-aluno">1. Aluno *</label>
                    <div class="autocompletar">
                        <input id="emp-aluno" name="busca" autocomplete="off" placeholder="Digite o nome do aluno...">
                        <div class="sugestoes" hidden></div>
                    </div>
                    <div class="escolhido" data-escolhido hidden></div>
                    <small>Escolha da lista ou digite o nome de um aluno não cadastrado.</small>
                </div>
                <div class="campo">
                    <label for="emp-turma">2. Turma</label>
                    <select id="emp-turma" name="turma"><option value="">Selecione...</option>${OPCOES_TURMA.map(t => `<option>${esc(t)}</option>`).join('')}</select>
                    <small>Preenchida automaticamente ao escolher o aluno.</small>
                </div>
                <div class="campo">
                    <label for="emp-livro">3. Livro *</label>
                    <select id="emp-livro" name="livro"><option value="">— Selecione um livro —</option>
                        ${porCodigo(books).map(b => `<option value="${esc(b.id)}" ${disp(b) ? '' : 'disabled'}>${esc(b.title)} ${disp(b) ? `(${disp(b)} disp.)` : '— ESGOTADO'}</option>`).join('')}
                    </select>
                    <label class="check"><input type="checkbox" name="manual"> Livro não cadastrado? Digitar título</label>
                    <input name="tituloManual" placeholder="Título do livro" hidden>
                    <small data-info-livro></small>
                </div>
            </div>
            <div class="form-grade tres">
                <div class="campo"><label for="emp-data">Data de retirada *</label><input id="emp-data" type="date" name="loanDate" value="${hoje()}" required></div>
                <div class="campo"><label for="emp-prazo">Previsão de devolução *</label><input id="emp-prazo" type="date" name="dueDate" value="${somarDias(hoje(), PRAZO_PADRAO)}" required></div>
                <div class="campo campo-botao"><button type="submit" class="btn btn-primario btn-grande">${icone('check', 18)} Efetivar empréstimo</button></div>
            </div>
            <p class="form-erro" hidden></p>
        </form>`;

    const form = el.querySelector('form');
    const busca = form.elements.busca;
    const sugestoes = el.querySelector('.sugestoes');
    const escolhido = el.querySelector('[data-escolhido]');
    const erro = el.querySelector('.form-erro');

    const escolher = s => {
        aluno = s;
        busca.value = '';
        sugestoes.hidden = true;
        if (s) {
            escolhido.innerHTML = `<div><strong>${esc(s.name)}</strong><span class="sub">${esc(s.grade || '')} ${s.shift ? `· ${esc(s.shift)}` : ''}</span></div>
                <button type="button" class="btn-icone" data-limpar-aluno aria-label="Trocar aluno">${icone('x', 16)}</button>`;
            form.elements.turma.value = s.grade || '';
        }
        escolhido.hidden = !s;
        busca.hidden = !!s;
    };

    busca.addEventListener('input', () => {
        const q = normalizar(busca.value);
        const achados = q ? porNome(students).filter(s => normalizar(s.name).includes(q)).slice(0, 8) : [];
        sugestoes.innerHTML = achados.map(s => `<button type="button" data-aluno="${esc(s.id)}"><strong>${esc(s.name)}</strong> <span class="sub">${esc(s.grade || '')}</span></button>`).join('');
        sugestoes.hidden = !achados.length;
    });
    delegar(el, 'click', '[data-aluno]', (e, b) => escolher(students.find(s => s.id === b.dataset.aluno)));
    delegar(el, 'click', '[data-limpar-aluno]', () => { escolher(null); form.elements.turma.value = ''; busca.focus(); });
    document.addEventListener('click', function fechar(e) {
        if (!el.isConnected) { document.removeEventListener('click', fechar); return; }
        if (!e.target.closest('.autocompletar')) sugestoes.hidden = true;
    });

    form.elements.manual.addEventListener('change', e => {
        form.elements.livro.hidden = e.target.checked;
        form.elements.tituloManual.hidden = !e.target.checked;
        if (e.target.checked) form.elements.tituloManual.focus();
    });
    form.elements.livro.addEventListener('change', e => {
        const b = books.find(x => x.id === e.target.value);
        el.querySelector('[data-info-livro]').textContent = b ? `${b.author || '—'} · Cód. ${b.code} · ${disp(b)} exemplar(es) disponível(is)` : '';
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        erro.hidden = true;
        const f = form.elements;
        const manual = f.manual.checked;
        const book = manual ? null : books.find(b => b.id === f.livro.value);
        const nomeAluno = aluno ? aluno.name : busca.value.trim();
        const falha = msg => { erro.textContent = msg; erro.hidden = false; };
        if (!nomeAluno) return falha('Escolha um aluno ou digite o nome.');
        if (manual && !f.tituloManual.value.trim()) return falha('Digite o título do livro.');
        if (!manual && !book) return falha('Selecione um livro do acervo.');
        if (book && disp(book) < 1) return falha('Este livro está esgotado.');
        if (!f.loanDate.value || !f.dueDate.value) return falha('Preencha as datas.');
        if (f.dueDate.value < f.loanDate.value) return falha('A devolução não pode ser antes da retirada.');

        const btn = form.querySelector('[type=submit]');
        btn.disabled = true;
        try {
            await store.adicionar(B, 'loans', {
                studentId: aluno?.id || null, studentName: nomeAluno,
                grade: f.turma.value || aluno?.grade || '—',
                bookTitle: book ? book.title : f.tituloManual.value.trim(), bookId: book?.id || null,
                loanDate: f.loanDate.value, dueDate: f.dueDate.value, status: 'active', returnDate: null
            });
            if (book) await store.atualizar(B, 'books', book.id, { available: Math.max(0, disp(book) - 1) });
            aviso('Empréstimo registrado com sucesso!');
            ctx.navegar('/biblioteca/historico');
        } catch (err) {
            erroAoSalvar(err);
            btn.disabled = false;
        }
    });
}

// ---------------------------------------------------------------------------
// Histórico (ativos) e Pendências (atrasados)
// ---------------------------------------------------------------------------
async function telaCirculacao(el, ctx, soAtrasados) {
    el.innerHTML = carregando();
    let { loans } = await carregarTudo(true);
    const titulo = soAtrasados ? 'Pendências' : 'Empréstimos Ativos';
    el.innerHTML = `${cabecalho(titulo, soAtrasados ? 'Livros com devolução em atraso' : 'Clique em "Devolver" para registrar a baixa',
        `<a class="btn btn-primario" href="#/biblioteca/emprestimo">${icone('plus', 16)}<span>Novo Empréstimo</span></a>`)}
        <div data-faixa></div>
        <div class="barra-filtros"><label class="busca-local">${icone('search', 16)}<input type="search" data-busca placeholder="Pesquisar aluno ou livro..." value="${esc(ctx.q || '')}"></label></div>
        <div data-lista></div>`;

    const desenhar = () => {
        const q = normalizar(el.querySelector('[data-busca]').value);
        let lista = ativos(loans).filter(l => !soAtrasados || atrasado(l));
        const total = lista.length;
        if (q) lista = lista.filter(l => normalizar(`${l.studentName} ${l.bookTitle} ${l.grade}`).includes(q));
        lista.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        el.querySelector('[data-faixa]').innerHTML = soAtrasados
            ? `<div class="faixa faixa-vermelho">${icone('triangle', 18)} Total: <strong>${total}</strong> pendência(s)</div>`
            : `<p class="nota">${total} empréstimo(s) ativo(s) · ${ativos(loans).filter(atrasado).length} em atraso</p>`;
        el.querySelector('[data-lista]').innerHTML = lista.length ? `<div class="lista-cartoes">${lista.map(l => `
            <div class="item-cartao ${atrasado(l) ? 'alerta' : ''}">
                <div class="cartao-icone tom-${atrasado(l) ? 'vermelho' : 'azul'}">${icone('book', 20)}</div>
                <div class="cartao-conteudo">
                    <div class="cartao-cabeca"><h3>${esc(l.studentName)}</h3><span class="sub">${esc(l.grade || '')}</span></div>
                    <p class="cartao-texto">📖 ${esc(l.bookTitle)}</p>
                    <div class="selos"><span class="sub">Retirada ${fmtData(l.loanDate)} · Devolver até ${fmtData(l.dueDate)}</span>
                        ${atrasado(l) ? selo(`${diasAtraso(l)} dia(s) de atraso`, 'vermelho') : ''}</div>
                </div>
                <div class="acoes-linha"><button type="button" class="btn ${atrasado(l) ? 'btn-perigo' : 'btn-verde'} btn-mini" data-devolver="${esc(l.id)}">${icone('check', 14)} Devolver</button></div>
            </div>`).join('')}</div>`
            : `<div class="cartao">${vazio(soAtrasados ? 'Nenhuma pendência! Tudo em dia. 🎉' : 'Nenhum empréstimo ativo.', 'book')}</div>`;
    };

    el.querySelector('[data-busca]').addEventListener('input', desenhar);
    delegar(el, 'click', '[data-devolver]', async (e, b) => {
        const loan = loans.find(l => l.id === b.dataset.devolver);
        if (!loan || !await confirmar(`Registrar a devolução de "${loan.bookTitle}" por ${loan.studentName}?`, { botao: 'Confirmar devolução', perigo: false })) return;
        b.disabled = true;
        try {
            await devolver(loan);
            loans = await store.listar(B, 'loans');
            aviso('Devolução registrada!');
            desenhar();
        } catch (err) { erroAoSalvar(err); b.disabled = false; }
    });
    desenhar();
}

// ---------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------
async function painel(el) {
    el.innerHTML = carregando();
    const { books, loans } = await carregarTudo(true);
    const at = ativos(loans);
    const atrasos = at.filter(atrasado).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    const recentes = maisRecentes(loans, 'loanDate').slice(0, 6);
    el.innerHTML = `
        ${cabecalho('Painel da Biblioteca', 'Gestão de paradidáticos e empréstimos')}
        ${indicadores([
            { rotulo: 'Volumes no acervo', valor: books.reduce((s, b) => s + qtd(b), 0), icone: 'library', tom: 'azul', rota: '/biblioteca/acervo', detalhe: `${books.length} título(s)` },
            { rotulo: 'Disponíveis', valor: books.reduce((s, b) => s + disp(b), 0), icone: 'check', tom: 'verde', rota: '/biblioteca/acervo' },
            { rotulo: 'Em circulação', valor: at.length, icone: 'repeat', tom: 'amarelo', rota: '/biblioteca/historico' },
            { rotulo: 'Atrasos', valor: atrasos.length, icone: 'triangle', tom: 'vermelho', rota: '/biblioteca/pendencias' }
        ])}
        <div class="duas-colunas">
            <div class="cartao bloco">
                <h2 class="secao-titulo">${icone('triangle', 18)} Alertas de atraso</h2>
                ${atrasos.length ? `<ul class="lista-simples">${atrasos.slice(0, 6).map(l => `
                    <li><div><strong>${esc(l.studentName)}</strong><span class="sub">${esc(l.bookTitle)}</span></div>${selo(`${diasAtraso(l)} dias`, 'vermelho')}</li>`).join('')}</ul>`
                    : vazio('Nenhuma pendência! 🎉', 'check')}
                ${atrasos.length > 6 ? `<a class="link-mais" href="#/biblioteca/pendencias">Ver todas ${icone('arrow', 14)}</a>` : ''}
            </div>
            <div class="cartao bloco">
                <h2 class="secao-titulo">${icone('clock', 18)} Empréstimos recentes</h2>
                ${recentes.length ? `<ul class="lista-simples">${recentes.map(l => `
                    <li><div><strong>${esc(l.studentName)}</strong><span class="sub">${esc(l.bookTitle)} · ${fmtData(l.loanDate)}</span></div>${situacao(l)}</li>`).join('')}</ul>`
                    : vazio('Nenhum empréstimo ainda.', 'book')}
            </div>
        </div>`;
}

// ---------------------------------------------------------------------------
// Relatórios
// ---------------------------------------------------------------------------
async function relatorios(el) {
    el.innerHTML = carregando();
    const { books, students, loans } = await carregarTudo(true);
    el.innerHTML = `${cabecalho('Relatórios', 'Visão consolidada da biblioteca', `<button type="button" class="btn btn-primario" data-imprimir>${icone('printer', 16)}<span>Imprimir / PDF</span></button>`)}
        ${indicadores([
            { rotulo: 'Alunos leitores', valor: students.length, icone: 'users', tom: 'azul' },
            { rotulo: 'Títulos no acervo', valor: books.length, icone: 'library', tom: 'azul' },
            { rotulo: 'Total de empréstimos', valor: loans.length, icone: 'book', tom: 'cinza' },
            { rotulo: 'Ativos', valor: ativos(loans).length, icone: 'repeat', tom: 'amarelo' },
            { rotulo: 'Devoluções', valor: loans.filter(l => l.status === 'returned').length, icone: 'check', tom: 'verde' },
            { rotulo: 'Em atraso', valor: loans.filter(atrasado).length, icone: 'triangle', tom: 'vermelho' }
        ])}
        <div class="cartao filtro-periodo">
            <label>Retirada de <input type="date" data-inicio></label>
            <label>até <input type="date" data-fim></label>
            <label>Situação <select data-status><option value="">Todas</option><option value="active">Ativos</option><option value="late">Atrasados</option><option value="returned">Devolvidos</option></select></label>
            <label>Turma <select data-turma><option value="">Todas</option>${OPCOES_TURMA.map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
        </div>
        <h2 class="secao-titulo">Histórico completo</h2>
        <div data-tabela></div>`;

    const filtrados = () => {
        const v = s => el.querySelector(s).value;
        let l = filtrarPeriodo(loans, 'loanDate', v('[data-inicio]'), v('[data-fim]'));
        const st = v('[data-status]');
        if (st === 'late') l = l.filter(atrasado);
        else if (st) l = l.filter(x => x.status === st);
        if (v('[data-turma]')) l = l.filter(x => codigoTurma(x.grade) === codigoTurma(v('[data-turma]')));
        return maisRecentes(l, 'loanDate');
    };
    const desenhar = () => {
        el.querySelector('[data-tabela]').innerHTML = tabela([
            { titulo: 'Aluno', valor: l => `<strong>${esc(l.studentName)}</strong>` },
            { titulo: 'Turma', valor: l => esc(l.grade || '—') },
            { titulo: 'Livro', valor: l => esc(l.bookTitle) },
            { titulo: 'Retirada', valor: l => fmtData(l.loanDate) },
            { titulo: 'Devolução prev.', valor: l => fmtData(l.dueDate) },
            { titulo: 'Devolvido em', valor: l => fmtData(l.returnDate) },
            { titulo: 'Situação', valor: l => situacao(l) }
        ], filtrados(), 'Nenhum empréstimo encontrado.');
    };
    el.addEventListener('change', desenhar);
    delegar(el, 'click', '[data-imprimir]', () => {
        const l = filtrados();
        const sit = x => x.status === 'returned' ? 'Devolvido' : atrasado(x) ? `Atrasado (${diasAtraso(x)}d)` : 'Ativo';
        relatorio('Relatório de Empréstimos', ['Aluno', 'Turma', 'Livro', 'Retirada', 'Devolução prev.', 'Devolvido em', 'Situação'],
            l.map(x => [x.studentName, x.grade, x.bookTitle, fmtData(x.loanDate), fmtData(x.dueDate), x.returnDate ? fmtData(x.returnDate) : '', sit(x)]),
            { periodo: textoPeriodo(el.querySelector('[data-inicio]').value, el.querySelector('[data-fim]').value) });
    });
    desenhar();
}

// ---------------------------------------------------------------------------
// Definição do módulo
// ---------------------------------------------------------------------------
export default {
    id: 'biblioteca',
    secoes: [
        { id: 'painel', nome: 'Painel', icone: 'grid' },
        { id: 'acervo', nome: 'Acervo Escolar', icone: 'library' },
        { id: 'alunos', nome: 'Alunos Leitores', icone: 'users' },
        { id: 'emprestimo', nome: 'Novo Empréstimo', icone: 'clipboardlist' },
        { id: 'historico', nome: 'Histórico / Baixa', icone: 'clock' },
        { id: 'pendencias', nome: 'Pendências', icone: 'triangle' },
        { id: 'relatorios', nome: 'Relatórios', icone: 'chart' }
    ],

    async render(secao, el, ctx) {
        switch (secao) {
            case 'painel': return painel(el);
            case 'acervo': return telaRegistros(el, ctx, telaAcervo);
            case 'alunos': return telaRegistros(el, ctx, telaAlunos(await store.listar(B, 'loans', { recarregar: true })));
            case 'emprestimo': return telaEmprestimo(el, ctx);
            case 'historico': return telaCirculacao(el, ctx, false);
            case 'pendencias': return telaCirculacao(el, ctx, true);
            case 'relatorios': return relatorios(el);
            default: el.innerHTML = vazio('Seção não encontrada.');
        }
    },

    async resumo() {
        const { books, loans } = await carregarTudo();
        const atrasos = loans.filter(atrasado).length;
        return {
            indicadores: [
                { rotulo: 'Empréstimos ativos', valor: ativos(loans).length, icone: 'repeat', tom: 'amarelo', rota: '/biblioteca/historico' },
                { rotulo: 'Livros em atraso', valor: atrasos, icone: 'triangle', tom: 'vermelho', rota: '/biblioteca/pendencias' },
                { rotulo: 'Disponíveis no acervo', valor: books.reduce((s, b) => s + disp(b), 0), icone: 'library', tom: 'verde', rota: '/biblioteca/acervo' }
            ],
            alertas: atrasos ? [{ texto: `${atrasos} livro(s) com devolução em atraso`, rota: '/biblioteca/pendencias', tom: 'vermelho' }] : []
        };
    },

    async buscar(q) {
        const { books, students, loans } = await carregarTudo();
        const t = normalizar(q);
        const achar = (lista, texto) => lista.filter(i => normalizar(texto(i)).includes(t));
        return [
            ...achar(books, b => `${b.title} ${b.author} ${b.code}`).map(b => ({ titulo: b.title, detalhe: `Livro ${b.code} — ${disp(b)} disponível(is)`, rota: '/biblioteca/acervo' })),
            ...achar(students, s => s.name).map(s => ({ titulo: s.name, detalhe: `Aluno leitor — ${s.grade || ''}`, rota: '/biblioteca/alunos' })),
            ...achar(ativos(loans), l => `${l.studentName} ${l.bookTitle}`).map(l => ({ titulo: `${l.studentName} · ${l.bookTitle}`, detalhe: `Empréstimo ativo — devolver até ${fmtData(l.dueDate)}`, rota: '/biblioteca/historico' }))
        ];
    }
};
