// ============================================================================
// TELA GENÉRICA DE REGISTROS
// Lista + busca + filtros + "Novo" + ações por item. Usada pelos três módulos.
// ============================================================================
import * as store from './store.js';
import {
    esc, normalizar, delegar, icone, cabecalho, botao, tabela, vazio, carregando,
    abrirFormulario, confirmar, aviso, erroAoSalvar
} from './ui.js';

/**
 * @param {HTMLElement} el   container da tela
 * @param {object} ctx       { q } busca inicial vinda da busca global
 * @param {object} cfg       configuração da tela (veja os módulos)
 */
export async function telaRegistros(el, ctx, cfg) {
    el.innerHTML = carregando();
    let lista;
    try {
        lista = await store.listar(cfg.banco, cfg.colecao, { recarregar: true });
    } catch (err) {
        console.error(err);
        el.innerHTML = cabecalho(cfg.titulo, cfg.subtitulo) + vazio('Não foi possível carregar os dados. Verifique a conexão e tente novamente.', 'alert');
        return;
    }

    const estado = { busca: ctx.q || '', filtros: {} };
    const acoesTopo = [
        cfg.exportar ? botao('Imprimir / PDF', { acao: 'exportar', icone: 'printer', tipo: 'claro' }) : '',
        cfg.botaoNovo ? botao(cfg.botaoNovo, { acao: 'novo', icone: 'plus' }) : ''
    ].join('');

    el.innerHTML = `
        ${cabecalho(cfg.titulo, cfg.subtitulo, acoesTopo)}
        ${cfg.topoExtra ? cfg.topoExtra() : ''}
        <div class="barra-filtros">
            <label class="busca-local">${icone('search', 16)}
                <input type="search" data-busca placeholder="${esc(cfg.dicaBusca || 'Pesquisar...')}" value="${esc(estado.busca)}">
            </label>
            ${(cfg.filtros || []).map(f => `
                <select data-filtro="${f.nome}" aria-label="${esc(f.rotulo)}">
                    <option value="">${esc(f.rotulo)}</option>
                    ${f.opcoes.map(o => {
                        const op = typeof o === 'string' ? { valor: o, texto: o } : o;
                        return `<option value="${esc(op.valor)}">${esc(op.texto)}</option>`;
                    }).join('')}
                </select>`).join('')}
            <span class="contador" data-contador></span>
        </div>
        <div data-resumo></div>
        <div data-lista></div>`;

    const filtrada = () => {
        let itens = cfg.ordenar ? cfg.ordenar(lista) : [...lista];
        const q = normalizar(estado.busca);
        if (q) itens = itens.filter(i => normalizar(cfg.busca(i)).includes(q));
        for (const f of cfg.filtros || []) {
            const v = estado.filtros[f.nome];
            if (v) itens = itens.filter(i => f.testar(i, v));
        }
        return itens;
    };

    const desenhar = () => {
        const itens = filtrada();
        el.querySelector('[data-contador]').textContent = `${itens.length} de ${lista.length} registro(s)`;
        if (cfg.resumo) el.querySelector('[data-resumo]').innerHTML = cfg.resumo(itens, lista);
        const alvo = el.querySelector('[data-lista]');
        if (cfg.cartao) {
            alvo.innerHTML = itens.length
                ? `<div class="lista-cartoes">${itens.map(i => `<div class="item-cartao" data-id="${esc(i.id)}">${cfg.cartao(i)}${acoesItem(i)}</div>`).join('')}</div>`
                : `<div class="cartao">${vazio(lista.length ? 'Nenhum registro encontrado com esses filtros.' : (cfg.textoVazio || 'Nenhum registro ainda.'))}</div>`;
        } else {
            const colunas = [...cfg.colunas];
            if (cfg.podeRemover !== false || cfg.acoesLinha) {
                colunas.push({ titulo: '', classe: 'col-acoes', valor: i => acoesItem(i) });
            }
            alvo.innerHTML = tabela(colunas, itens, lista.length ? 'Nenhum registro encontrado com esses filtros.' : (cfg.textoVazio || 'Nenhum registro ainda.'));
        }
    };

    const acoesItem = i => `<div class="acoes-linha">
        ${cfg.acoesLinha ? cfg.acoesLinha(i) : ''}
        ${cfg.podeRemover !== false ? `<button type="button" class="btn-icone perigo" data-item-acao="remover" data-id="${esc(i.id)}" title="Remover" aria-label="Remover">${icone('trash', 16)}</button>` : ''}
    </div>`;

    // --- eventos ---
    el.querySelector('[data-busca]').addEventListener('input', e => { estado.busca = e.target.value; desenhar(); });
    el.querySelectorAll('[data-filtro]').forEach(s => s.addEventListener('change', () => { estado.filtros[s.dataset.filtro] = s.value; desenhar(); }));

    delegar(el, 'click', '[data-acao="novo"]', () => abrirNovo());
    delegar(el, 'click', '[data-acao="exportar"]', () => cfg.exportar(filtrada(), estado));
    delegar(el, 'click', '[data-item-acao]', async (e, btn) => {
        const item = lista.find(i => i.id === btn.dataset.id);
        if (!item) return;
        const acao = btn.dataset.itemAcao;
        if (acao === 'remover') {
            if (!await confirmar(cfg.textoRemover || 'Remover este registro? Esta ação não pode ser desfeita.')) return;
            try {
                await (cfg.aoRemover ? cfg.aoRemover(item) : store.remover(cfg.banco, cfg.colecao, item.id));
                lista = await store.listar(cfg.banco, cfg.colecao);
                aviso('Registro removido.');
                desenhar();
            } catch (err) { erroAoSalvar(err); }
        } else if (cfg.acoes?.[acao]) {
            await cfg.acoes[acao](item, { redesenhar: async () => { lista = await store.listar(cfg.banco, cfg.colecao); desenhar(); } });
        }
    });
    if (cfg.aoMudarItem) {
        delegar(el, 'change', '[data-item-campo]', async (e, campo) => {
            const item = lista.find(i => i.id === campo.dataset.id);
            if (item) await cfg.aoMudarItem(item, campo.dataset.itemCampo, campo.value, campo);
        });
    }

    async function abrirNovo() {
        const campos = typeof cfg.campos === 'function' ? await cfg.campos() : cfg.campos;
        abrirFormulario({
            titulo: cfg.tituloForm || cfg.botaoNovo,
            campos,
            valores: cfg.valoresIniciais ? cfg.valoresIniciais() : {},
            botao: cfg.botaoSalvar || 'Salvar',
            largura: cfg.larguraForm,
            aoAbrir: cfg.aoAbrirForm,
            aoSalvar: async (dados, form) => {
                const final = cfg.preparar ? await cfg.preparar(dados, form, lista) : dados;
                await store.adicionar(cfg.banco, cfg.colecao, final);
                lista = await store.listar(cfg.banco, cfg.colecao);
                aviso(cfg.textoSalvo || 'Registro salvo com sucesso.');
                cfg.depoisDeSalvar?.(final);
                desenhar();
            }
        });
    }

    desenhar();
    if (ctx.abrirNovo && cfg.botaoNovo) abrirNovo();
}
