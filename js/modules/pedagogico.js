// ============================================================================
// MÓDULO PEDAGÓGICO  (banco "ped" — mesmas coleções do antigo site)
// students · occurrences · teacher_occurrences · diary · early_exits
// ============================================================================
import * as store from '../store.js';
import { telaRegistros } from '../registros.js';
import { TURMAS, codigoTurma } from '../config.js';
import {
    esc, icone, cabecalho, indicadores, selo, carregando, vazio, delegar, erroUsuario,
    fmtData, fmtDataHora, hoje, agoraHora, somarDias, maisRecentes, normalizar, paraData,
    imprimirRelatorio, textoPeriodo, filtrarPeriodo
} from '../ui.js';

const B = 'ped';
const SETOR = 'Coordenação Pedagógica';
const GRAVIDADES = ['Leve', 'Média', 'Grave'];
const TOM_GRAVIDADE = { 'Leve': 'azul', 'Média': 'amarelo', 'Grave': 'vermelho' };
const MOTIVOS = ['Doença', 'Consulta Médica', 'Autorização dos Pais', 'Emergência Familiar', 'Outros'];
const TOM_MOTIVO = { 'Doença': 'vermelho', 'Consulta Médica': 'azul', 'Autorização dos Pais': 'verde', 'Emergência Familiar': 'amarelo' };
const CATEGORIAS_DIARIO = ['Atendimento Aluno', 'Reunião de Pais', 'Pauta Pedagógica', 'Observação Disciplinar', 'Outros'];
const COLECOES = ['students', 'occurrences', 'teacher_occurrences', 'diary', 'early_exits'];

const OPCOES_TURMA = TURMAS.map(t => ({ valor: t.codigo, texto: t.codigo }));
const FILTRO_TURMA = (campo) => ({ nome: 'turma', rotulo: 'Todas as turmas', opcoes: OPCOES_TURMA, testar: (i, v) => codigoTurma(i[campo]) === v });

const carregarTudo = (recarregar = false) =>
    Promise.all(COLECOES.map(c => store.listar(B, c, { recarregar }))).then(r => Object.fromEntries(COLECOES.map((c, i) => [c, r[i]])));

const porNome = lista => [...lista].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
const dataCurta = iso => fmtData(iso);
const relatorio = (titulo, colunas, linhas, extra = {}) => imprimirRelatorio({ titulo, setor: SETOR, colunas, linhas, ...extra });

// ---------------------------------------------------------------------------
// Campo "aluno": escolhe da lista cadastrada OU digita o nome
// ---------------------------------------------------------------------------
async function camposAluno() {
    const alunos = porNome(await store.listar(B, 'students'));
    return [
        { nome: 'aluno', rotulo: 'Aluno', tipo: 'select', inteiro: true, opcoes: [
            { valor: '', texto: '✏️ Aluno não cadastrado — digitar o nome' },
            ...alunos.map(a => ({ valor: a.id, texto: `${a.name}${a.grade ? ` (${a.grade})` : ''}` }))] },
        { nome: 'nomeManual', rotulo: 'Nome do aluno', dica: 'Digite o nome completo', inteiro: true },
        { nome: 'turma', rotulo: 'Turma', tipo: 'select', opcoes: [{ valor: '', texto: 'Selecione...' }, ...OPCOES_TURMA] }
    ];
}

function ligarCampoAluno(form) {
    const sel = form.elements.aluno;
    const manual = form.querySelector('[data-campo="nomeManual"]');
    const atualizar = async () => {
        manual.hidden = !!sel.value;
        if (sel.value) {
            const a = (await store.listar(B, 'students')).find(x => x.id === sel.value);
            if (a?.grade) form.elements.turma.value = codigoTurma(a.grade);
        }
    };
    sel.addEventListener('change', atualizar);
    atualizar();
}

async function resolverAluno(dados) {
    if (dados.aluno) {
        const a = (await store.listar(B, 'students')).find(x => x.id === dados.aluno);
        return { studentId: dados.aluno, studentName: a?.name || dados.nomeManual, studentGrade: dados.turma || a?.grade || '' };
    }
    if (!dados.nomeManual) throw erroUsuario('Escolha um aluno da lista ou digite o nome.');
    return { studentId: 'manual', studentName: dados.nomeManual, studentGrade: dados.turma };
}

// ---------------------------------------------------------------------------
// Cartões
// ---------------------------------------------------------------------------
const cartaoOcorrenciaAluno = o => `
    <div class="cartao-icone tom-${TOM_GRAVIDADE[o.severity] || 'cinza'}">${icone('triangle', 20)}</div>
    <div class="cartao-conteudo">
        <div class="cartao-cabeca"><h3>${esc(o.studentName || 'Aluno não identificado')}</h3>
            <span class="sub">${esc(o.studentGrade || 'Turma não informada')} · ${dataCurta(o.date)}</span></div>
        <p class="cartao-texto">${esc(o.description)}</p>
        <div class="selos">${selo(o.severity || 'Leve', TOM_GRAVIDADE[o.severity])}
            ${o.actionTaken ? selo(`Providência: ${o.actionTaken}`, 'cinza') : ''}
            ${o.reportedBy ? `<span class="sub">por ${esc(o.reportedBy)}</span>` : ''}</div>
    </div>`;

const cartaoOcorrenciaProfessor = o => `
    <div class="cartao-icone tom-${TOM_GRAVIDADE[o.severity] || 'cinza'}">${icone('shield', 20)}</div>
    <div class="cartao-conteudo">
        <div class="cartao-cabeca"><h3>${esc(o.teacherName)}</h3>
            <span class="sub">${[o.subject, o.involvedClass && `Turma ${o.involvedClass}`].filter(Boolean).map(esc).join(' · ')}${o.subject || o.involvedClass ? ' · ' : ''}${dataCurta(o.date)}</span></div>
        <p class="cartao-texto">${esc(o.description)}</p>
        <div class="selos">${selo(o.severity || 'Leve', TOM_GRAVIDADE[o.severity])}
            ${o.actionTaken ? selo(`Providência: ${o.actionTaken}`, 'cinza') : ''}</div>
    </div>`;

const cartaoSaida = s => `
    <div class="cartao-icone tom-verde">${icone('logout', 20)}</div>
    <div class="cartao-conteudo">
        <div class="cartao-cabeca"><h3>${esc(s.studentName)}</h3>
            <span class="sub">${esc(s.studentGrade || 'Turma não informada')} · ${dataCurta(s.date)}</span></div>
        <div class="selos">${selo(s.motivo || 'Outros', TOM_MOTIVO[s.motivo] || 'cinza')}
            ${selo(`🕐 Saída: ${s.horaSaida || '—'}`, 'cinza')}
            ${s.responsavel ? selo(`👤 ${s.responsavel}`, 'azul') : ''}</div>
        ${s.observacao ? `<p class="cartao-texto">${esc(s.observacao)}</p>` : ''}
    </div>`;

const cartaoDiario = e => `
    <div class="cartao-icone tom-azul">${icone('book', 20)}</div>
    <div class="cartao-conteudo">
        <div class="cartao-cabeca"><h3>${esc(e.title)}</h3>
            <span class="sub">${esc(fmtDataHora(e.createdAt))} · por ${esc(e.authorName || '—')}</span></div>
        <div class="selos">${selo(e.tag || 'Relato', 'azul')}</div>
        <p class="cartao-texto pre">${esc(e.content)}</p>
    </div>`;

// ---------------------------------------------------------------------------
// Telas de registros
// ---------------------------------------------------------------------------
function telas(ctx) {
    const autor = ctx.sessao.nome;
    return {
        alunos: {
            banco: B, colecao: 'students',
            titulo: 'Alunos', subtitulo: 'Cadastro de estudantes acompanhados pela coordenação',
            botaoNovo: 'Novo Aluno', dicaBusca: 'Pesquisar por nome ou responsável...',
            campos: [
                { nome: 'name', rotulo: 'Nome Completo', obrigatorio: true, inteiro: true },
                { nome: 'grade', rotulo: 'Turma', tipo: 'select', obrigatorio: true, opcoes: [{ valor: '', texto: 'Selecione...' }, ...OPCOES_TURMA] },
                { nome: 'responsible', rotulo: 'Responsável' },
                { nome: 'phone', rotulo: 'Telefone', tipo: 'tel', dica: '(81) 90000-0000' }
            ],
            filtros: [FILTRO_TURMA('grade')],
            ordenar: porNome,
            busca: s => `${s.name} ${s.responsible} ${s.grade}`,
            textoRemover: 'Remover este aluno do cadastro? As ocorrências já registradas continuam guardadas.',
            colunas: [
                { titulo: 'Nome', valor: s => `<div class="com-avatar"><span class="avatar-letra">${esc((s.name || '?').charAt(0))}</span><strong>${esc(s.name)}</strong></div>` },
                { titulo: 'Turma', valor: s => selo(s.grade || '—', 'cinza') },
                { titulo: 'Responsável', valor: s => esc(s.responsible || '—') },
                { titulo: 'Telefone', valor: s => esc(s.phone || '—') }
            ],
            exportar: l => relatorio('Lista de Alunos', ['Nome', 'Turma', 'Responsável', 'Telefone'], l.map(s => [s.name, s.grade, s.responsible, s.phone]))
        },

        'ocorrencias-alunos': {
            banco: B, colecao: 'occurrences',
            titulo: 'Ocorrências – Alunos', subtitulo: 'Controle disciplinar do corpo discente',
            botaoNovo: 'Nova Ocorrência', tituloForm: 'Nova Ocorrência – Aluno', dicaBusca: 'Pesquisar por aluno ou descrição...',
            campos: async () => [
                ...await camposAluno(),
                { nome: 'date', rotulo: 'Data', tipo: 'date', obrigatorio: true },
                { nome: 'description', rotulo: 'Descrição', tipo: 'textarea', dica: 'Descreva o ocorrido...', obrigatorio: true, inteiro: true },
                { nome: 'severity', rotulo: 'Gravidade', tipo: 'select', opcoes: GRAVIDADES },
                { nome: 'actionTaken', rotulo: 'Providência', dica: 'Ex: Ligação aos pais' }
            ],
            valoresIniciais: () => ({ date: hoje() }),
            aoAbrirForm: ligarCampoAluno,
            preparar: async d => ({ ...await resolverAluno(d), date: d.date, description: d.description, severity: d.severity || 'Leve', actionTaken: d.actionTaken, reportedBy: autor }),
            filtros: [FILTRO_TURMA('studentGrade'), { nome: 'gravidade', rotulo: 'Todas as gravidades', opcoes: GRAVIDADES, testar: (i, v) => i.severity === v }],
            ordenar: l => maisRecentes(l, 'date'),
            busca: o => `${o.studentName} ${o.description} ${o.actionTaken} ${o.studentGrade}`,
            cartao: cartaoOcorrenciaAluno,
            textoRemover: 'Remover esta ocorrência? Esta ação não pode ser desfeita.',
            exportar: l => relatorio('Ocorrências de Alunos', ['Aluno', 'Turma', 'Data', 'Gravidade', 'Descrição', 'Providência'],
                l.map(o => [o.studentName, o.studentGrade, dataCurta(o.date), o.severity, o.description, o.actionTaken]), { responsavel: autor })
        },

        'ocorrencias-professores': {
            banco: B, colecao: 'teacher_occurrences',
            titulo: 'Ocorrências – Professores', subtitulo: 'Registro de ocorrências do corpo docente',
            botaoNovo: 'Nova Ocorrência', tituloForm: 'Nova Ocorrência – Professor', dicaBusca: 'Pesquisar por professor, disciplina ou descrição...',
            campos: [
                { nome: 'teacherName', rotulo: 'Nome do Professor', obrigatorio: true },
                { nome: 'subject', rotulo: 'Disciplina' },
                { nome: 'involvedClass', rotulo: 'Turma Envolvida', tipo: 'select', opcoes: [{ valor: '', texto: 'Não se aplica' }, ...OPCOES_TURMA] },
                { nome: 'date', rotulo: 'Data', tipo: 'date', obrigatorio: true },
                { nome: 'description', rotulo: 'Descrição', tipo: 'textarea', obrigatorio: true, inteiro: true },
                { nome: 'severity', rotulo: 'Gravidade', tipo: 'select', opcoes: GRAVIDADES },
                { nome: 'actionTaken', rotulo: 'Providência' }
            ],
            valoresIniciais: () => ({ date: hoje() }),
            preparar: d => ({ ...d, severity: d.severity || 'Leve', reportedBy: autor }),
            filtros: [FILTRO_TURMA('involvedClass'), { nome: 'gravidade', rotulo: 'Todas as gravidades', opcoes: GRAVIDADES, testar: (i, v) => i.severity === v }],
            ordenar: l => maisRecentes(l, 'date'),
            busca: o => `${o.teacherName} ${o.subject} ${o.description} ${o.involvedClass}`,
            cartao: cartaoOcorrenciaProfessor,
            textoRemover: 'Remover esta ocorrência? Esta ação não pode ser desfeita.',
            exportar: l => relatorio('Ocorrências de Professores', ['Professor', 'Disciplina', 'Turma', 'Data', 'Gravidade', 'Descrição', 'Providência'],
                l.map(o => [o.teacherName, o.subject, o.involvedClass, dataCurta(o.date), o.severity, o.description, o.actionTaken]), { responsavel: autor })
        },

        diario: {
            banco: B, colecao: 'diary',
            titulo: 'Diário da Coordenação', subtitulo: 'Histórico de ações e atendimentos',
            botaoNovo: 'Nova Entrada', tituloForm: 'Nova Entrada no Diário', botaoSalvar: 'Registrar', dicaBusca: 'Pesquisar no diário...',
            campos: [
                { nome: 'title', rotulo: 'Título', obrigatorio: true, inteiro: true },
                { nome: 'tag', rotulo: 'Categoria', tipo: 'select', opcoes: CATEGORIAS_DIARIO, inteiro: true },
                { nome: 'content', rotulo: 'Relato', tipo: 'textarea', linhas: 6, obrigatorio: true, inteiro: true }
            ],
            preparar: d => ({ ...d, authorName: autor }),
            filtros: [{ nome: 'tag', rotulo: 'Todas as categorias', opcoes: CATEGORIAS_DIARIO, testar: (i, v) => i.tag === v }],
            ordenar: l => [...l].sort((a, b) => (paraData(b.createdAt)?.getTime() || 0) - (paraData(a.createdAt)?.getTime() || 0)),
            busca: e => `${e.title} ${e.content} ${e.tag} ${e.authorName}`,
            cartao: cartaoDiario,
            podeRemover: false,
            exportar: l => relatorio('Diário da Coordenação', ['Data', 'Categoria', 'Título', 'Relato', 'Autor'],
                l.map(e => [fmtDataHora(e.createdAt), e.tag, e.title, e.content, e.authorName]), { responsavel: autor })
        },

        'saida-antecipada': {
            banco: B, colecao: 'early_exits',
            titulo: 'Saída Antecipada', subtitulo: 'Alunos que saíram antes do horário previsto',
            botaoNovo: 'Registrar Saída', tituloForm: 'Registrar Saída Antecipada', botaoSalvar: 'Registrar', dicaBusca: 'Pesquisar por aluno ou responsável...',
            campos: async () => [
                ...await camposAluno(),
                { nome: 'date', rotulo: 'Data', tipo: 'date', obrigatorio: true },
                { nome: 'horaSaida', rotulo: 'Hora da Saída', tipo: 'time', obrigatorio: true },
                { nome: 'motivo', rotulo: 'Motivo', tipo: 'select', opcoes: MOTIVOS },
                { nome: 'responsavel', rotulo: 'Responsável que buscou', dica: 'Nome do responsável', inteiro: true },
                { nome: 'observacao', rotulo: 'Observações', tipo: 'textarea', linhas: 2, inteiro: true }
            ],
            valoresIniciais: () => ({ date: hoje(), horaSaida: agoraHora() }),
            aoAbrirForm: ligarCampoAluno,
            preparar: async d => ({ ...await resolverAluno(d), date: d.date, horaSaida: d.horaSaida, motivo: d.motivo || 'Outros', responsavel: d.responsavel, observacao: d.observacao, registradoPor: autor }),
            filtros: [FILTRO_TURMA('studentGrade'), { nome: 'motivo', rotulo: 'Todos os motivos', opcoes: MOTIVOS, testar: (i, v) => i.motivo === v }],
            ordenar: l => maisRecentes(l, 'date'),
            busca: s => `${s.studentName} ${s.responsavel} ${s.observacao} ${s.motivo}`,
            resumo: (itens, todos) => `<div class="faixa faixa-verde">${icone('calendar', 18)} Saídas hoje: <strong>${todos.filter(s => s.date === hoje()).length}</strong> · Total registrado: <strong>${todos.length}</strong></div>`,
            cartao: cartaoSaida,
            textoRemover: 'Remover este registro de saída?',
            exportar: l => relatorio('Saídas Antecipadas', ['Aluno', 'Turma', 'Data', 'Hora', 'Motivo', 'Responsável', 'Obs.'],
                l.map(s => [s.studentName, s.studentGrade, dataCurta(s.date), s.horaSaida, s.motivo, s.responsavel, s.observacao]), { responsavel: autor })
        }
    };
}

// ---------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------
function rankingTurmas(d) {
    const contagem = {};
    d.occurrences.forEach(o => { const t = codigoTurma(o.studentGrade) || 'Sem turma'; contagem[t] = (contagem[t] || 0) + 1; });
    d.teacher_occurrences.forEach(o => { if (o.involvedClass) { const t = codigoTurma(o.involvedClass); contagem[t] = (contagem[t] || 0) + 1; } });
    return Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 6);
}

async function painel(el) {
    el.innerHTML = carregando();
    const d = await carregarTudo(true);
    const ranking = rankingTurmas(d);
    const max = ranking[0]?.[1] || 1;
    const graves30 = d.occurrences.filter(o => o.severity === 'Grave' && o.date >= somarDias(hoje(), -30)).length;
    const recentes = maisRecentes(d.occurrences, 'date').slice(0, 5);

    el.innerHTML = `
        ${cabecalho('Painel Pedagógico', 'Resumo geral da coordenação')}
        ${indicadores([
            { rotulo: 'Alunos cadastrados', valor: d.students.length, icone: 'users', tom: 'azul', rota: '/pedagogico/alunos' },
            { rotulo: 'Ocorrências de alunos', valor: d.occurrences.length, icone: 'alert', tom: 'vermelho', rota: '/pedagogico/ocorrencias-alunos', detalhe: `${graves30} grave(s) nos últimos 30 dias` },
            { rotulo: 'Ocorrências de professores', valor: d.teacher_occurrences.length, icone: 'shield', tom: 'amarelo', rota: '/pedagogico/ocorrencias-professores' },
            { rotulo: 'Saídas antecipadas', valor: d.early_exits.length, icone: 'logout', tom: 'verde', rota: '/pedagogico/saida-antecipada', detalhe: `${d.early_exits.filter(s => s.date === hoje()).length} hoje` }
        ])}
        <div class="duas-colunas">
            <div class="cartao bloco">
                <h2 class="secao-titulo">${icone('chart', 18)} Turmas com mais ocorrências</h2>
                ${ranking.length ? ranking.map(([turma, n], i) => `
                    <div class="barra-linha">
                        <span class="barra-rotulo">${i + 1}. Turma ${esc(turma)}</span>
                        <div class="barra"><div style="width:${Math.round(n / max * 100)}%"></div></div>
                        <strong>${n}</strong>
                    </div>`).join('') : vazio('Nenhuma ocorrência registrada ainda.', 'chart')}
                <p class="nota">Soma de ocorrências de alunos e de professores.</p>
            </div>
            <div class="cartao bloco">
                <h2 class="secao-titulo">${icone('clock', 18)} Últimas ocorrências</h2>
                ${recentes.length ? `<ul class="lista-simples">${recentes.map(o => `
                    <li><div><strong>${esc(o.studentName || '—')}</strong><span class="sub">${esc(o.studentGrade || '')} · ${dataCurta(o.date)}</span></div>
                    ${selo(o.severity || 'Leve', TOM_GRAVIDADE[o.severity])}</li>`).join('')}</ul>` : vazio('Nenhuma ocorrência ainda.', 'alert')}
                <a class="link-mais" href="#/pedagogico/ocorrencias-alunos">Ver todas ${icone('arrow', 14)}</a>
            </div>
        </div>`;
}


// ---------------------------------------------------------------------------
// Relatórios
// ---------------------------------------------------------------------------
async function relatorios(el, ctx) {
    el.innerHTML = carregando();
    const d = await carregarTudo(true);
    const autor = ctx.sessao.nome;
    el.innerHTML = `${cabecalho('Relatórios', 'Gere relatórios em PDF (use "Salvar como PDF" na janela de impressão)')}
        <div class="cartao filtro-periodo">
            <label>Data início <input type="date" data-inicio></label>
            <label>Data fim <input type="date" data-fim></label>
            <label>Turma <select data-turma><option value="">Todas</option>${OPCOES_TURMA.map(t => `<option>${t.valor}</option>`).join('')}</select></label>
            <button type="button" class="btn btn-claro" data-limpar>Limpar</button>
        </div>
        <div class="grade-relatorios" data-cartoes></div>`;

    const f = () => ({ ini: el.querySelector('[data-inicio]').value, fim: el.querySelector('[data-fim]').value, turma: el.querySelector('[data-turma]').value });
    const daTurma = (lista, campo, turma) => turma ? lista.filter(i => codigoTurma(i[campo]) === turma) : lista;
    const dados = () => {
        const { ini, fim, turma } = f();
        return {
            alunos: porNome(daTurma(d.students, 'grade', turma)),
            oa: maisRecentes(daTurma(filtrarPeriodo(d.occurrences, 'date', ini, fim), 'studentGrade', turma), 'date'),
            op: maisRecentes(daTurma(filtrarPeriodo(d.teacher_occurrences, 'date', ini, fim), 'involvedClass', turma), 'date'),
            saidas: maisRecentes(daTurma(filtrarPeriodo(d.early_exits, 'date', ini, fim), 'studentGrade', turma), 'date'),
            diario: filtrarPeriodo(d.diary, 'createdAt', ini, fim)
        };
    };
    const cartoes = [
        { id: 'alunos', titulo: 'Lista de Alunos', icone: 'users', n: x => x.alunos.length, nota: 'Filtra só por turma' },
        { id: 'oa', titulo: 'Ocorrências – Alunos', icone: 'alert', n: x => x.oa.length },
        { id: 'op', titulo: 'Ocorrências – Professores', icone: 'shield', n: x => x.op.length },
        { id: 'saidas', titulo: 'Saídas Antecipadas', icone: 'logout', n: x => x.saidas.length },
        { id: 'diario', titulo: 'Diário da Coordenação', icone: 'book', n: x => x.diario.length, nota: 'Filtra só por período' }
    ];
    const desenhar = () => {
        const x = dados();
        el.querySelector('[data-cartoes]').innerHTML = cartoes.map(c => `
            <div class="cartao relatorio">
                <div class="relatorio-topo">${icone(c.icone, 20)}<h3>${esc(c.titulo)}</h3></div>
                <div class="relatorio-numero">${c.n(x)}</div><small>${esc(c.nota || 'registros')}</small>
                <button type="button" class="btn btn-primario" data-gerar="${c.id}">${icone('printer', 16)} Gerar PDF</button>
            </div>`).join('');
    };
    el.addEventListener('change', e => { if (e.target.matches('[data-inicio],[data-fim],[data-turma]')) desenhar(); });
    delegar(el, 'click', '[data-limpar]', () => { el.querySelectorAll('[data-inicio],[data-fim],[data-turma]').forEach(i => { i.value = ''; }); desenhar(); });
    delegar(el, 'click', '[data-gerar]', (e, b) => {
        const x = dados(); const { ini, fim, turma } = f();
        const p = { periodo: `${textoPeriodo(ini, fim)}${turma ? ` · Turma ${turma}` : ''}`, responsavel: autor };
        const t = telas(ctx);
        ({
            alunos: () => relatorio('Lista de Alunos', ['Nome', 'Turma', 'Responsável', 'Telefone'], x.alunos.map(s => [s.name, s.grade, s.responsible, s.phone]), { ...p, periodo: turma ? `Turma ${turma}` : 'Todas as turmas' }),
            oa: () => relatorio('Ocorrências de Alunos', ['Aluno', 'Turma', 'Data', 'Gravidade', 'Descrição', 'Providência'], x.oa.map(o => [o.studentName, o.studentGrade, dataCurta(o.date), o.severity, o.description, o.actionTaken]), p),
            op: () => relatorio('Ocorrências de Professores', ['Professor', 'Disciplina', 'Turma', 'Data', 'Gravidade', 'Descrição', 'Providência'], x.op.map(o => [o.teacherName, o.subject, o.involvedClass, dataCurta(o.date), o.severity, o.description, o.actionTaken]), p),
            saidas: () => relatorio('Saídas Antecipadas', ['Aluno', 'Turma', 'Data', 'Hora', 'Motivo', 'Responsável', 'Obs.'], x.saidas.map(s => [s.studentName, s.studentGrade, dataCurta(s.date), s.horaSaida, s.motivo, s.responsavel, s.observacao]), p),
            diario: () => t.diario.exportar(t.diario.ordenar(x.diario))
        })[b.dataset.gerar]();
    });
    desenhar();
}

// ---------------------------------------------------------------------------
// Definição do módulo
// ---------------------------------------------------------------------------
export default {
    id: 'pedagogico',
    secoes: [
        { id: 'painel', nome: 'Painel', icone: 'grid' },
        { id: 'alunos', nome: 'Alunos', icone: 'users' },
        { id: 'ocorrencias-alunos', nome: 'Ocorr. – Alunos', icone: 'alert' },
        { id: 'ocorrencias-professores', nome: 'Ocorr. – Professores', icone: 'shield' },
        { id: 'diario', nome: 'Diário da Coordenação', icone: 'book' },
        { id: 'saida-antecipada', nome: 'Saída Antecipada', icone: 'logout' },
        { id: 'relatorios', nome: 'Relatórios', icone: 'chart' }
    ],

    async render(secao, el, ctx) {
        if (secao === 'painel') return painel(el);
        if (secao === 'relatorios') return relatorios(el, ctx);
        const t = telas(ctx)[secao];
        if (t) return telaRegistros(el, ctx, t);
        el.innerHTML = vazio('Seção não encontrada.');
    },

    async resumo() {
        const d = await carregarTudo();
        const semana = somarDias(hoje(), -7);
        const graves = d.occurrences.filter(o => o.severity === 'Grave' && o.date >= semana).length;
        const saidasHoje = d.early_exits.filter(s => s.date === hoje()).length;
        return {
            indicadores: [
                { rotulo: 'Ocorrências (7 dias)', valor: d.occurrences.filter(o => o.date >= semana).length, icone: 'alert', tom: 'vermelho', rota: '/pedagogico/ocorrencias-alunos' },
                { rotulo: 'Saídas antecipadas hoje', valor: saidasHoje, icone: 'logout', tom: 'verde', rota: '/pedagogico/saida-antecipada' },
                { rotulo: 'Alunos acompanhados', valor: d.students.length, icone: 'users', tom: 'azul', rota: '/pedagogico/alunos' }
            ],
            alertas: graves ? [{ texto: `${graves} ocorrência(s) grave(s) nos últimos 7 dias`, rota: '/pedagogico/ocorrencias-alunos', tom: 'vermelho' }] : []
        };
    },

    async buscar(q) {
        const d = await carregarTudo();
        const t = normalizar(q);
        const achar = (lista, texto) => lista.filter(i => normalizar(texto(i)).includes(t));
        return [
            ...achar(d.students, s => `${s.name} ${s.responsible}`).map(s => ({ titulo: s.name, detalhe: `Aluno — Turma ${s.grade || '—'}`, rota: '/pedagogico/alunos' })),
            ...achar(d.occurrences, o => `${o.studentName} ${o.description}`).map(o => ({ titulo: o.studentName, detalhe: `Ocorrência ${o.severity || ''} em ${dataCurta(o.date)}`, rota: '/pedagogico/ocorrencias-alunos' })),
            ...achar(d.teacher_occurrences, o => `${o.teacherName} ${o.description}`).map(o => ({ titulo: o.teacherName, detalhe: `Ocorrência de professor em ${dataCurta(o.date)}`, rota: '/pedagogico/ocorrencias-professores' })),
            ...achar(d.early_exits, s => `${s.studentName} ${s.responsavel}`).map(s => ({ titulo: s.studentName, detalhe: `Saída antecipada em ${dataCurta(s.date)}`, rota: '/pedagogico/saida-antecipada' })),
            ...achar(d.diary, e => `${e.title} ${e.content}`).map(e => ({ titulo: e.title, detalhe: `Diário — ${e.tag || ''}`, rota: '/pedagogico/diario' }))
        ];
    }
};
