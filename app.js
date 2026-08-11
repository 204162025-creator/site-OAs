/**
 * Main Application Controller
 * @module MainApp
 */

import { AuthManager } from './auth.js';
import { StockService } from './services.js';
import { StockUtils } from './utils.js';
import { PDFService } from './pdf-service.js';

document.addEventListener('DOMContentLoaded', () => {
    // ESTADO REATIVO DA APLICAÇÃO
    const state = { 
        produtosImportados: [], 
        ordensAbastecimento: [], 
        currentUserRole: 'adm', 
        currentFilter: 'todos', 
        filterDestino: 'todos', 
        filterTipo: 'todos', 
        base64LogoCache: null,
        itensSelecionadosDiag: new Set() // Armazena seleções entre pesquisas no Diagnóstico
    };

    // MAPEAMENTO DO DOM
    const DOM = { 
        loginScreen: document.getElementById('login-screen'), 
        appContent: document.getElementById('app-content'), 
        loginForm: document.getElementById('login-form'), 
        loginEmail: document.getElementById('login-email'), 
        loginPass: document.getElementById('login-password'), 
        loginError: document.getElementById('login-error'), 
        userEmail: document.getElementById('user-display-email'), 
        userRole: document.getElementById('user-display-role'), 
        btnLogout: document.getElementById('btn-logout'), 
        fileInput: document.getElementById('excel-file-input'), 
        dropZone: document.getElementById('excel-drop-zone'), 
        btnAvancarPlan: document.getElementById('btn-avancar-planejamento'), 
        btnGerarLote: document.getElementById('btn-gerar-lote'), 
        btnExportarPdfControle: document.getElementById('btn-exportar-pdf-controle'),
        containerDiag: document.getElementById('container-diagnostico'), 
        containerPlan: document.getElementById('container-planejamento'), 
        containerControle: document.getElementById('container-controle'), 
        badgeDiag: document.getElementById('badge-diag'), 
        badgeDiagSelecionados: document.getElementById('badge-diag-selecionados'),
        badgePlanSelecionados: document.getElementById('badge-plan-selecionados'),
        searchInputControle: document.getElementById('search-input-controle'),
        searchInputDiag: document.getElementById('search-input-diagnostico'),
        searchInputPlan: document.getElementById('search-input-planejamento')
    };

    // Função utilitária para extrair o valor de estoque mais representativo
    function obterValorEstoqueNumerico(item) {
        const extrairNumero = (texto) => {
            if (!texto) return 0;
            const match = texto.match(/-?\d+(\.\d+)?/);
            return match ? parseFloat(match[0]) : 0;
        };

        const valorCaixa = extrairNumero(item.valCaixa);
        if (valorCaixa !== 0) return valorCaixa;

        return extrairNumero(item.valUnidade);
    }

    // Função auxiliar para formatar a data
    function formatarDataHora(rawDate) {
        if (!rawDate) return 'N/A';
        try {
            const date = new Date(rawDate);
            if (isNaN(date.getTime())) return 'N/A';
            
            return date.toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return 'N/A';
        }
    }

    // Função para atualizar a contagem de itens selecionados na Fase de Diagnóstico
    function atualizarContadorDiagnostico() {
        const badge = DOM.badgeDiagSelecionados || document.getElementById('badge-diag-selecionados');
        if (!badge) return;
        badge.innerText = state.itensSelecionadosDiag.size;
    }

    // 1. INICIALIZADORES
    function preCarregarLogo() { 
        try { 
            const img = new Image(); 
            img.src = 'carimbo.png'; 
            img.onload = function () { 
                const canvas = document.createElement('canvas'); 
                canvas.width = this.naturalWidth || this.width || 300; 
                canvas.height = this.naturalHeight || this.height || 300; 
                const ctx = canvas.getContext('2d'); 
                ctx.drawImage(this, 0, 0); 
                try { 
                    state.base64LogoCache = canvas.toDataURL('image/png'); 
                } catch (e) { 
                    console.warn("Erro ao fazer cache da logo:", e); 
                } 
            }; 
        } catch (err) { 
            console.error("Falha no preCarregarLogo:", err); 
        } 
    } 

    async function initSession() {
        preCarregarLogo();
        const sessionUser = await AuthManager.checkSession();
        
        if (sessionUser) {
            DOM.userEmail.innerText = sessionUser.email;
            state.currentUserRole = sessionUser.role;
            DOM.userRole.innerText = state.currentUserRole.toUpperCase();
            DOM.loginScreen.style.display = 'none'; 
            DOM.appContent.style.display = 'block'; 
            
            aplicarRestricoesDeCargo(); 
            await carregarOrdensDoBanco(); 
            conectarEventosDeFiltroStatus();
        }
    }

    function aplicarRestricoesDeCargo() { 
        const role = (state.currentUserRole || '').toLowerCase().trim(); 
        const abas = { 
            upload: document.getElementById('nav-tab-upload'), 
            diag: document.getElementById('nav-tab-diag'), 
            plan: document.getElementById('nav-tab-plan'), 
            cont: document.getElementById('nav-tab-cont') 
        }; 

        // Libera todas as abas inicialmente
        Object.values(abas).forEach(b => { if(b) b.disabled = false; }); 

        if(DOM.btnAvancarPlan) DOM.btnAvancarPlan.style.display = 'inline-block'; 
        if(DOM.btnGerarLote) DOM.btnGerarLote.style.display = 'inline-block'; 

        // ADM e Expedição SP têm acesso a todas as etapas de criação
        if (role === 'adm' || role === 'expedicaosp') {
            return;
        }
        
        // PRODUÇÃO (SP e BA) só acessam o Monitoramento
        if (role === 'producaosp' || role === 'producaoba') { 
            if(abas.upload) abas.upload.disabled = true; 
            if(abas.diag) abas.diag.disabled = true; 
            if(abas.plan) abas.plan.disabled = true; 
            
            if(DOM.btnAvancarPlan) DOM.btnAvancarPlan.style.display = 'none'; 
            if(DOM.btnGerarLote) DOM.btnGerarLote.style.display = 'none'; 

            // Redireciona para a aba 4 (Monitoramento)
            setTimeout(() => { if(abas.cont) abas.cont.click(); }, 100); 
        } 
    }

    async function carregarOrdensDoBanco() { 
        state.ordensAbastecimento = await StockService.fetchOrdens();
        renderStage1_Sincronizado(); 
        renderStage2_Sincronizado(); 
        renderStage3(); 
        updateMetrics(); 
    } 

    // 2. RENDERIZADORES DE INTERFACE (UI)
    function renderStage1_Sincronizado() { 
        if(!DOM.containerDiag) return;
        DOM.containerDiag.innerHTML = ''; 
        
        let itensDiag = [...state.produtosImportados]; 
        if(DOM.badgeDiag) DOM.badgeDiag.innerText = itensDiag.length; 

        if (itensDiag.length === 0) { 
            DOM.containerDiag.innerHTML = '<p style="text-align:center; color:#64748b; padding:24px; width:100%;">Nenhum registro carregado na memória temporária. Vá na aba de upload.</p>'; 
            atualizarContadorDiagnostico();
            return; 
        } 

        const termoBusca = DOM.searchInputDiag ? DOM.searchInputDiag.value.toLowerCase().trim() : '';
        if (termoBusca) {
            itensDiag = itensDiag.filter(p => p.produto.toLowerCase().includes(termoBusca) || p.id.toLowerCase().includes(termoBusca));
        }

        itensDiag.sort((a, b) => obterValorEstoqueNumerico(a) - obterValorEstoqueNumerico(b));

        const table = document.createElement('table'); 
        table.style = "width: 100%; border-collapse: collapse; margin-top: 15px; font-family: sans-serif;"; 
        table.innerHTML = ` 
            <thead> 
                <tr style="background-color: #1e3a8a; color: white;"> 
                    <th style="width: 50px; padding: 12px; text-align: center;"><input type="checkbox" id="select-all-diag"></th> 
                    <th style="padding: 12px; text-align: left;">PRODUTO</th> 
                    <th style="width: 250px; padding: 12px; text-align: left;">Folga de Estoque</th> 
                    <th style="width: 180px; padding: 12px; text-align: center;">QTD. SUGERIDA (+30%)</th> 
                </tr> 
            </thead> 
            <tbody></tbody> 
        `; 

        const tbody = table.querySelector('tbody'); 
        itensDiag.forEach((p, idx) => { 
            const tr = document.createElement('tr'); 
            tr.style.backgroundColor = idx % 2 === 0 ? "#ffffff" : "#f8fafc"; 
            
            const possuiOrdemAtiva = state.ordensAbastecimento.some(oa => 
                oa.produto.trim().toUpperCase() === p.produto.trim().toUpperCase() && 
                ['aberta', 'programada', 'parada'].includes(oa.status)
            );

            const alertaHtml = possuiOrdemAtiva 
                ? `<div style="color: #ef4444; font-size: 11px; font-weight: bold; margin-top: 4px;">⚠️ Já existe uma solicitação ativa cadastrada para este produto!</div>` 
                : ''; 

            const isChecked = state.itensSelecionadosDiag.has(p.id) ? 'checked' : '';

            tr.innerHTML = ` 
                <td style="padding: 12px; text-align: center;"><input type="checkbox" class="select-item-diag" data-id="${p.id}" ${isChecked}></td> 
                <td style="padding: 12px;"> 
                    <div style="font-weight: 600; color: #1e293b;">${p.produto}</div> 
                    ${alertaHtml} 
                </td> 
                <td style="padding: 10px 12px; font-size: 12px; line-height: 1.6;"> 
                    <div style="color: #0f172a;"><b>Unidade 1:</b> ${p.valUnidade || 'N/A'}</div> 
                    <div style="color: #0369a1; font-weight: bold;"><b>Unidade 2:</b> ${p.valCaixa || 'N/A'}</div> 
                    <div style="color: #0f172a;"><b>Unidade 3:</b> ${p.valPacote || 'N/A'}</div> 
                </td> 
                <td style="padding: 12px; text-align: center;"> 
                    <input type="text" class="form-control text-center input-qtd-diag" data-id="${p.id}" value="${p.quantidade}" style="width: 100%; text-align: center; font-weight: bold;"> 
                </td> 
            `; 
            tbody.appendChild(tr); 
        }); 

        DOM.containerDiag.appendChild(table); 

        // SALVAR ALTERAÇÃO DE QUANTIDADE NO ESTADO EM TEMPO REAL
        tbody.querySelectorAll('.input-qtd-diag').forEach(input => {
            input.addEventListener('input', (e) => {
                const id = e.target.getAttribute('data-id');
                const item = state.produtosImportados.find(prod => prod.id === id);
                if (item) {
                    item.quantidade = e.target.value; 
                }
            });
        });

        // Salvar preferências de checkboxes e atualizar contador
        tbody.querySelectorAll('.select-item-diag').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const id = e.target.getAttribute('data-id');
                if (e.target.checked) state.itensSelecionadosDiag.add(id);
                else state.itensSelecionadosDiag.delete(id);
                atualizarContadorDiagnostico();
            });
        });

        const selectAll = table.querySelector('#select-all-diag'); 
        if (selectAll) { 
            selectAll.addEventListener('change', (e) => { 
                table.querySelectorAll('.select-item-diag').forEach(cb => {
                    cb.checked = e.target.checked;
                    const id = cb.getAttribute('data-id');
                    if (e.target.checked) state.itensSelecionadosDiag.add(id);
                    else state.itensSelecionadosDiag.delete(id);
                }); 
                atualizarContadorDiagnostico();
            }); 
        } 

        atualizarContadorDiagnostico();
    }

    function renderStage2_Sincronizado() { 
        if(!DOM.containerPlan) return;
        DOM.containerPlan.innerHTML = ''; 
        
        let itensPlan = state.ordensAbastecimento.filter(o => o.status === 'planejamento'); 

        if (itensPlan.length === 0) { 
            DOM.containerPlan.innerHTML = '<p style="text-align:center; color:#64748b; padding:24px; width:100%;">Nenhum item selecionado para definição de escopo.</p>'; 
            if(DOM.badgePlanSelecionados) DOM.badgePlanSelecionados.innerText = '0';
            return; 
        } 

        const termoBusca = DOM.searchInputPlan ? DOM.searchInputPlan.value.toLowerCase().trim() : '';
        if (termoBusca) {
            itensPlan = itensPlan.filter(p => p.produto.toLowerCase().includes(termoBusca) || p.id.toLowerCase().includes(termoBusca));
        }

        itensPlan.sort((a, b) => obterValorEstoqueNumerico(a) - obterValorEstoqueNumerico(b));

        const table = document.createElement('table'); 
        table.style = "width: 100%; border-collapse: collapse; margin-top: 15px; font-family: sans-serif;"; 
        table.innerHTML = ` 
            <thead> 
                <tr style="background-color: #1e3a8a; color: white;"> 
                    <th style="width: 50px; padding: 12px; text-align: center;"><input type="checkbox" id="select-all-plan"></th> 
                    <th style="padding: 12px; text-align: left;">Nº ORDEM / PRODUTO</th> 
                    <th style="width: 220px; padding: 12px; text-align: left;">Folga de Estoque</th> 
                    <th style="width: 130px; padding: 12px; text-align: center;">QUANTIDADE</th> 
                    <th style="width: 130px; padding: 12px; text-align: center;">DESTINO</th> 
                    <th style="width: 150px; padding: 12px; text-align: center;">CLASSIFICAÇÃO</th> 
                    <th style="width: 180px; padding: 12px; text-align: left;">RESPONSÁVEL</th> 
                    <th style="width: 90px; padding: 12px; text-align: center;">AÇÕES</th> 
                </tr> 
            </thead> 
            <tbody></tbody> 
        `; 

        const tbody = table.querySelector('tbody'); 
        itensPlan.forEach((p, idx) => { 
            const tr = document.createElement('tr'); 
            tr.style.backgroundColor = idx % 2 === 0 ? "#ffffff" : "#f8fafc"; 
            const dest = p.destino || 'sp'; 
            const tip = p.tipo || 'estoque'; 

            tr.innerHTML = ` 
                <td style="padding: 12px; text-align: center;"><input type="checkbox" class="select-item-plan" data-id="${p.id}" data-produto="${p.produto}"></td> 
                <td style="padding: 12px;"> 
                    <div style="font-weight: 600; color: #1e293b;">${p.produto}</div> 
                    <small style="color:#64748b;">ID: ${p.id}</small> 
                </td> 
                <td style="padding: 10px 12px; font-size: 12px; line-height: 1.5;"> 
                    <div style="color: #0f172a;"><b>Unidade 1:</b> ${p.valUnidade || 'N/A'}</div> 
                    <div style="color: #0369a1; font-weight: bold;"><b>Unidade 2:</b> ${p.valCaixa || 'N/A'}</div> 
                    <div style="color: #0f172a;"><b>Unidade 3:</b> ${p.valPacote || 'N/A'}</div> 
                </td> 
                <td style="padding: 12px; text-align: center;"><input type="text" class="form-control text-center" id="qtd-plan-${p.id}" value="${p.quantidade}"></td> 
                <td style="padding: 12px; text-align: center;"> 
                    <select id="plan-destino-${p.id}" class="form-control" style="height:34px; font-size:12px;"> 
                        <option value="sp" ${dest === 'sp' ? 'selected' : ''}>SP</option> 
                        <option value="bahia" ${dest === 'bahia' ? 'selected' : ''}>Bahia</option> 
                        <option value="compra" ${dest === 'compra' ? 'selected' : ''}>Compra</option> 
                    </select> 
                </td> 
                <td style="padding: 12px; text-align: center;"> 
                    <select id="plan-tipo-${p.id}" class="form-control" style="height:34px; font-size:12px;"> 
                        <option value="estoque" ${tip === 'estoque' ? 'selected' : ''}>Estoque</option> 
                        <option value="pedido" ${tip === 'pedido' ? 'selected' : ''}>Pedido / Venda</option> 
                    </select> 
                </td> 
                <td style="padding: 12px;"><input type="text" class="form-control" id="target-resp-${p.id}" value="${p.responsavel || 'Operador Geral'}"></td> 
                <td style="padding: 12px; text-align: center;"> 
                    <button class="btn-excluir-plan" style="background:#ef4444; color:white; border:none; padding:6px 10px; border-radius:4px; cursor:pointer; font-size:12px; font-weight:bold;">Excluir</button> 
                </td> 
            `; 

            const btnExcluir = tr.querySelector('.btn-excluir-plan');
            if (btnExcluir) {
                btnExcluir.addEventListener('click', async () => {
                    const confirmacao = await Swal.fire({
                        title: 'Remover do Planejamento?',
                        text: `Deseja remover "${p.produto}"?`,
                        icon: 'warning',
                        showCancelButton: true,
                        confirmButtonText: 'Sim, remover',
                        cancelButtonText: 'Cancelar',
                        confirmButtonColor: '#ef4444'
                    });

                    if (!confirmacao.isConfirmed) return;

                    try {
                        if (typeof StockService.deleteOrdem === 'function') {
                            await StockService.deleteOrdem(p.id);
                        } else if (typeof StockService.excluirOrdemComAuditoria === 'function') {
                            await StockService.excluirOrdemComAuditoria(p.id, {
                                ordemId: p.id,
                                produto: p.produto,
                                motivo: "Removido na etapa de Planejamento",
                                autorizado_por: "Sistema",
                                excluido_por: DOM.userEmail ? DOM.userEmail.innerText : 'Usuário',
                                data_exclusao: new Date().toISOString()
                            });
                        }

                        state.ordensAbastecimento = state.ordensAbastecimento.filter(o => o.id !== p.id);
                        await carregarOrdensDoBanco();

                    } catch (err) {
                        state.ordensAbastecimento = state.ordensAbastecimento.filter(o => o.id !== p.id);
                        renderStage2_Sincronizado();
                    }
                });
            }

            tbody.appendChild(tr); 
        }); 

        DOM.containerPlan.appendChild(table); 

        const atualizarContagemEVerificarDuplicados = () => {
            const cbs = table.querySelectorAll('.select-item-plan:checked');
            if (DOM.badgePlanSelecionados) DOM.badgePlanSelecionados.innerText = cbs.length;

            const nomesSel = Array.from(cbs).map(cb => cb.getAttribute('data-produto').trim().toUpperCase());
            const duplicados = nomesSel.filter((item, index) => nomesSel.indexOf(item) !== index);

            if (duplicados.length > 0) {
                const itensUnicos = [...new Set(duplicados)];
                Swal.fire({
                    title: 'Atenção com Duplicados!',
                    html: `Você selecionou mais de uma ordem para o mesmo produto:<br><br><b>- ${itensUnicos.join('<br>- ')}</b>`,
                    icon: 'warning',
                    confirmButtonText: 'OK',
                    confirmButtonColor: '#1e3a8a'
                });
            }
        };

        tbody.querySelectorAll('.select-item-plan').forEach(cb => {
            cb.addEventListener('change', atualizarContagemEVerificarDuplicados);
        });

        const selectAll = table.querySelector('#select-all-plan'); 
        if (selectAll) { 
            selectAll.addEventListener('change', (e) => { 
                table.querySelectorAll('.select-item-plan').forEach(cb => cb.checked = e.target.checked); 
                atualizarContagemEVerificarDuplicados();
            }); 
        } 
    }

    // ABA 4: MONITORAR ATENDIMENTO / CONTROLE DE FLUXO
    function renderStage3() { 
        if(!DOM.containerControle) return;
        renderizarFiltrosExtras(); 
        DOM.containerControle.innerHTML = ''; 
        const role = (state.currentUserRole || '').toLowerCase().trim(); 
        const termoBusca = DOM.searchInputControle ? DOM.searchInputControle.value.toLowerCase().trim() : ''; 

        let ordensFiltradas = state.ordensAbastecimento.filter(oa => { 
            if (['diagnostico', 'planejamento'].includes(oa.status)) return false; 
            
            const destOrdem = (oa.destino || 'sp').toLowerCase().trim();

            // RESTRICÕES DE VISIBILIDADE POR PERFIL / REGIONAL
            if (role === 'producaosp' && destOrdem !== 'sp') return false;
            if (role === 'producaoba' && destOrdem !== 'bahia') return false;

            const passesStatus = (state.currentFilter === 'todos' || oa.status === state.currentFilter); 
            const passesDestino = (state.filterDestino === 'todos' || destOrdem === state.filterDestino); 
            const passesTipo = (state.filterTipo === 'todos' || (oa.tipo || 'estoque') === state.filterTipo); 
            const passesSearch = oa.produto.toLowerCase().includes(termoBusca) || oa.id.toLowerCase().includes(termoBusca); 

            return passesStatus && passesDestino && passesTipo && passesSearch; 
        }); 

        if (ordensFiltradas.length === 0) { 
            DOM.containerControle.innerHTML = '<p style="text-align:center; color:#64748b; width:100%; padding:24px;">Nenhuma ordem localizada para este perfil / filtros.</p>'; 
            return; 
        } 

        ordensFiltradas.sort((a, b) => {
            const dataA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const dataB = b.created_at ? new Date(b.created_at).getTime() : 0;
            return dataA - dataB; 
        });

        const table = document.createElement('table'); 
        table.id = "table-controle-final"; 
        table.style = "width: 100%; border-collapse: collapse; font-family: sans-serif; background: #ffffff; margin-top:10px;"; 
        table.innerHTML = ` 
            <thead> 
                <tr style="background-color: #1e3a8a; color: white;"> 
                    <th style="width: 40px; padding: 10px; text-align: center;"><input type="checkbox" id="select-all-controle"></th> 
                    <th style="width: 110px; padding: 10px; text-align: center;">Nº ORDEM</th> 
                    <th style="width: 140px; padding: 10px; text-align: center;">DATA DE ABERTURA</th> 
                    <th style="padding: 10px; text-align: left;">PRODUTO</th> 
                    <th style="width: 220px; padding: 10px; text-align: left;">Folga de Estoque</th> 
                    <th style="width: 130px; padding: 10px; text-align: center;">QUANTIDADE</th> 
                    <th style="width: 120px; padding: 10px; text-align: center;">DESTINO</th> 
                    <th style="width: 140px; padding: 10px; text-align: center;">CLASSIFICAÇÃO</th> 
                    <th style="width: 160px; padding: 10px; text-align: center;">STATUS FLUXO</th> 
                    <th style="width: 100px; padding: 10px; text-align: center;">AÇÕES</th>
                </tr> 
            </thead> 
            <tbody></tbody> 
        `; 

        const tbody = table.querySelector('tbody'); 

        ordensFiltradas.forEach((oa, idx) => {
            const tr = document.createElement("tr");
            tr.style.backgroundColor = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
            tr.style.borderBottom = "1px solid #e2e8f0";

            const statusAtual = (oa.status || '').toLowerCase().trim();
            const isAdm = (role === 'adm');
            const isExpedicao = (role === 'expedicaosp');
            const isAtendida = (statusAtual === 'atendida');
            const isParcial = (statusAtual === 'parcial');

            // 1. Edição de quantidade bloqueada para expedição e produção (ou ordens finalizadas para não-ADMs)
            const isQtdBloqueada = (isAtendida && !isAdm) || ['expedicaosp', 'producaosp', 'producaoba'].includes(role);

            // 2. Alteração de Status: LIBERADA PARA PRODUÇÃO E ADM (bloqueada apenas para Expedição)
            const isStatusBloqueado = (role === 'expedicaosp');

            // 3. Regra de exclusão: 
            // ADM pode tudo.
            // EXPEDIÇÃO só pode se o status for exatamente 'aberta'.
            // PRODUÇÃO nunca pode.
            let podeExcluir = false;
            if (isAdm) {
                podeExcluir = true;
            } else if (isExpedicao) {
                podeExcluir = (statusAtual === 'aberta');
            }

            const qtdProduzidaRegistrada = oa.qtd_produzida || oa.quantidade_atendida || '';
            const exibeQtdProduzida = (isAtendida || isParcial) && qtdProduzidaRegistrada;

            tr.innerHTML = `
                <td style="padding: 10px; text-align: center;"><input type="checkbox" class="select-item-controle" data-id="${oa.id}"></td>
                <td style="padding: 10px; text-align: center; font-weight: bold; color: #1e293b;">${oa.id}</td>
                <td style="padding: 10px; text-align: center; font-size: 12px;">${formatarDataHora(oa.created_at)}</td>
                <td style="padding: 10px; font-weight: 500; color: #0f172a;">${oa.produto}</td>
                <td style="padding: 8px 10px; font-size: 11px;">
                    <div><b>Und.1:</b> ${oa.valUnidade || 'N/A'}</div>
                    <div style="color: #0369a1;"><b> Und.2:</b> ${oa.valCaixa || 'N/A'}</div>
                    <div><b>Und.3: </b> ${oa.valPacote || 'N/A'}</div>
                </td>
                <td style="padding: 10px; text-align: center;">
                    <input type="text" class="input-qtd-dinamica form-control" data-id="${oa.id}" value="${oa.quantidade || ''}" ${isQtdBloqueada ? 'disabled' : ''} style="width: 100%; text-align: center; font-weight: bold; height: 32px; font-size: 12px;">
                </td>
                <td style="padding: 10px; text-align: center; text-transform: uppercase; font-size: 12px;">${oa.destino || 'SP'}</td>
                <td style="padding: 10px; text-align: center; font-size: 12px;">${oa.tipo || 'Estoque'}</td>
                <td style="padding: 10px; text-align: center;">
                    <select class="select-status-db form-control" ${isStatusBloqueado ? 'disabled' : ''} style="height:30px; font-size:12px;">
                        <option value="aberta" ${oa.status === 'aberta' ? 'selected' : ''}>Aberta</option>
                        <option value="programada" ${oa.status === 'programada' ? 'selected' : ''}>Programada</option>
                        <option value="parcial" ${oa.status === 'parcial' ? 'selected' : ''}>Atend. Parcial</option>
                        <option value="atendida" ${oa.status === 'atendida' ? 'selected' : ''}>Atendida</option>
                        <option value="parada" ${oa.status === 'parada' ? 'selected' : ''}>Parada</option>
                    </select>

                    ${exibeQtdProduzida ? `<div class="qtd-atendida-info" style="margin-top: 4px; font-size: 11px; font-weight: bold; color: #15803d; background: #dcfce7; border-radius: 4px; padding: 2px 4px;">Atendido: ${qtdProduzidaRegistrada}</div>` : ''}
                </td>
                <td style="padding: 10px; text-align: center;">
                    <button class="btn-excluir" style="background:#ef4444; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer; font-size:12px; font-weight:bold;">Apagar</button>
                </td>
            `;

            const inputQtd = tr.querySelector('.input-qtd-dinamica');
            if (inputQtd && !isQtdBloqueada) {
                inputQtd.addEventListener('change', async (e) => {
                    const novoValor = e.target.value.trim();
                    oa.quantidade = novoValor;
                    try {
                        await StockService.updateOrdemStatus(oa.id, { quantidade: novoValor });
                    } catch (err) {
                        console.error("Erro ao atualizar quantidade no BD:", err);
                    }
                });
            }

            const selectStatus = tr.querySelector(".select-status-db");
            if (selectStatus && !isStatusBloqueado) {
                selectStatus.addEventListener("change", async (e) => {
                    const novoStatus = e.target.value;
                    let qtdProduzida = oa.qtd_produzida || null;

                    if (novoStatus === 'atendida' || novoStatus === 'parcial') {
                        const { value: entradaQtd } = await Swal.fire({
                            title: 'Quantidade Produzida',
                            text: `Informe a quantidade produzida/atendida para a ordem ${oa.id}:`,
                            input: 'text',
                            inputValue: oa.qtd_produzida || oa.quantidade,
                            showCancelButton: true,
                            confirmButtonText: 'Confirmar',
                            cancelButtonText: 'Cancelar',
                            confirmButtonColor: '#1e3a8a',
                            inputValidator: (value) => {
                                if (!value || !value.trim()) {
                                    return 'Você precisa informar a quantidade!';
                                }
                            }
                        });
                        
                        if (!entradaQtd) {
                            e.target.value = oa.status;
                            return;
                        }
                        qtdProduzida = entradaQtd.trim();
                    } else {
                        qtdProduzida = null;
                    }

                    await StockService.updateOrdemStatus(oa.id, {
                        status: novoStatus,
                        qtd_produzida: qtdProduzida
                    });
                    await carregarOrdensDoBanco();
                });
            }

            const btnExcluir = tr.querySelector(".btn-excluir");
            if (btnExcluir) {
                btnExcluir.addEventListener("click", async () => {
                    // VERIFICA PERMISSÃO DE EXCLUSÃO
                    if (!podeExcluir) {
                        const mensagemAviso = isExpedicao
                            ? 'A Expedição só possui permissão para apagar solicitações com status "Aberta".'
                            : 'Seu perfil não possui autorização para apagar/excluir ordens de abastecimento.';

                        return Swal.fire({
                            title: 'Ação Negada!',
                            text: mensagemAviso,
                            icon: 'warning',
                            confirmButtonColor: '#ef4444'
                        });
                    }

                    // SE TIVER PERMISSÃO, ABRE O MODAL DE AUDITORIA
                    const { value: formValues } = await Swal.fire({
                        title: `Excluir Ordem #${oa.id}`,
                        html:
                            `<p style="font-size:13px; color:#64748b; margin-bottom:15px;"><b>Produto:</b> ${oa.produto}</p>` +
                            `<input id="swal-motivo" class="swal2-input" placeholder="Justificativa da exclusão (obrigatório)" style="margin: 5px auto; width: 85%; font-size: 14px;">` +
                            `<input id="swal-autorizado" class="swal2-input" placeholder="Quem autorizou? (obrigatório)" style="margin: 5px auto; width: 85%; font-size: 14px;">` +
                            `<input id="swal-obs" class="swal2-input" placeholder="Observações (opcional)" style="margin: 5px auto; width: 85%; font-size: 14px;">`,
                        focusConfirm: false,
                        showCancelButton: true,
                        confirmButtonText: 'Confirmar Exclusão',
                        cancelButtonText: 'Cancelar',
                        confirmButtonColor: '#ef4444',
                        preConfirm: () => {
                            const motivo = document.getElementById('swal-motivo').value.trim();
                            const autorizado = document.getElementById('swal-autorizado').value.trim();
                            const obs = document.getElementById('swal-obs').value.trim();

                            if (!motivo || !autorizado) {
                                Swal.showValidationMessage('Informe a Justificativa e Quem Autorizou!');
                                return false;
                            }
                            return { motivo, autorizado, obs };
                        }
                    });

                    if (!formValues) return;

                    try {
                        const dadosAuditoria = {
                            ordemId: oa.id,
                            produto: oa.produto,
                            motivo: formValues.motivo,
                            autorizado_por: formValues.autorizado,
                            observacoes: formValues.obs,
                            excluido_por: DOM.userEmail ? DOM.userEmail.innerText : role,
                            data_exclusao: new Date().toISOString()
                        };

                        await StockService.excluirOrdemComAuditoria(oa.id, dadosAuditoria);
                        state.ordensAbastecimento = state.ordensAbastecimento.filter(item => item.id !== oa.id);
                        await carregarOrdensDoBanco();

                        Swal.fire({
                            title: 'Sucesso!',
                            text: 'Solicitação excluída e registrada com sucesso.',
                            icon: 'success',
                            confirmButtonColor: '#1e3a8a'
                        });

                    } catch (error) {
                        console.error("Erro ao excluir solicitação:", error);
                        Swal.fire({
                            title: 'Erro!',
                            text: 'Ocorreu um erro ao excluir: ' + error.message,
                            icon: 'error',
                            confirmButtonColor: '#ef4444'
                        });
                    }
                });
            }

            tbody.appendChild(tr);
        });

        DOM.containerControle.appendChild(table); 

        const selectAllControle = table.querySelector('#select-all-controle');
        if (selectAllControle) {
            selectAllControle.addEventListener('change', (e) => {
                table.querySelectorAll('.select-item-controle').forEach(cb => cb.checked = e.target.checked);
            });
        }
    }

    function renderizarFiltrosExtras() { 
        if(!DOM.containerControle) return;
        let boxFiltros = document.getElementById('box-filtros-extras'); 
        const role = state.currentUserRole;

        if(!boxFiltros) { 
            boxFiltros = document.createElement('div'); 
            boxFiltros.id = 'box-filtros-extras'; 
            boxFiltros.style = 'margin-bottom: 15px; display: flex; flex-direction: column; gap: 10px; background: #f1f5f9; padding: 12px; border-radius: 6px; width: 100%; box-sizing: border-box;'; 
            
            const ocultarSelectDestino = (role === 'producaosp' || role === 'producaoba');

            boxFiltros.innerHTML = ` 
                <div style="display: flex; gap: 15px; flex-wrap: wrap;">
                    ${!ocultarSelectDestino ? `
                    <div style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:bold; color:#475569;">Filtro Destino: 
                        <select id="f-destino" class="form-control" style="width:auto; height:34px; padding:5px 10px; font-size:13px;"> 
                            <option value="todos"> Todos Destinos</option> 
                            <option value="sp"> SP</option> 
                            <option value="bahia"> Bahia</option> 
                            <option value="compra"> Compra</option> 
                        </select> 
                    </div>` : ''}
                    <div style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:bold; color:#475569;">Filtro Classificação: 
                        <select id="f-tipo" class="form-control" style="width:auto; height:34px; padding:5px 10px; font-size:13px;"> 
                            <option value="todos"> Todas Classificações</option> 
                            <option value="estoque">Estoque</option> 
                            <option value="pedido">Pedido / Venda</option> 
                        </select> 
                    </div> 
                </div>
            `; 
            DOM.containerControle.parentNode.insertBefore(boxFiltros, DOM.containerControle); 
            
            const selDestino = document.getElementById('f-destino');
            if (selDestino) {
                selDestino.addEventListener('change', (e) => { 
                    state.filterDestino = e.target.value; 
                    renderStage3(); 
                    updateMetrics(); 
                }); 
            }

            document.getElementById('f-tipo').addEventListener('change', (e) => { 
                state.filterTipo = e.target.value; 
                renderStage3(); 
                updateMetrics(); 
            }); 
        } 
    } 

    function updateMetrics() { 
        const counts = { aberta: 0, programada: 0, parcial: 0, atendida: 0, parada: 0 }; 
        const termoBusca = DOM.searchInputControle ? DOM.searchInputControle.value.toLowerCase().trim() : '';
        const role = state.currentUserRole;

        const ordensFiltradasPeloContexto = state.ordensAbastecimento.filter(oa => { 
            if (['diagnostico', 'planejamento'].includes(oa.status)) return false; 

            const destOrdem = (oa.destino || 'sp').toLowerCase();
            if (role === 'producaosp' && destOrdem !== 'sp') return false;
            if (role === 'producaoba' && destOrdem !== 'bahia') return false;

            const passesStatus = (state.currentFilter === 'todos' || oa.status === state.currentFilter);
            const passesDestino = (state.filterDestino === 'todos' || destOrdem === state.filterDestino); 
            const passesTipo = (state.filterTipo === 'todos' || (oa.tipo || 'estoque') === state.filterTipo); 
            const passesSearch = oa.produto.toLowerCase().includes(termoBusca) || oa.id.toLowerCase().includes(termoBusca); 

            return passesStatus && passesDestino && passesTipo && passesSearch; 
        });

        ordensFiltradasPeloContexto.forEach(oa => { 
            if (counts[oa.status] !== undefined) {
                counts[oa.status]++; 
            }
        }); 

        Object.keys(counts).forEach(k => { 
            const el = document.getElementById(`count-${k}`); 
            if (el) {
                el.innerText = counts[k]; 
            }
        }); 
    }

    // 3. SINCRONIZAÇÃO ENTRE BOTOES E CARDS DE STATUS
    function conectarEventosDeFiltroStatus() {
        window.aplicarFiltroStatus = function(novoStatus) {
            state.currentFilter = novoStatus;

            const botoes = document.querySelectorAll('.filter-pill, .btn-filter, [data-filter], button');
            botoes.forEach(btn => {
                const texto = btn.innerText.toLowerCase().trim();
                let matches = false;

                if (novoStatus === 'todos' && texto.includes('todos')) matches = true;
                else if (novoStatus === 'aberta' && texto === 'aberta') matches = true;
                else if (novoStatus === 'programada' && texto.includes('programada')) matches = true;
                else if (novoStatus === 'parcial' && texto.includes('parcial')) matches = true;
                else if (novoStatus === 'atendida' && texto.includes('atendida')) matches = true;
                else if (novoStatus === 'parada' && texto.includes('parada')) matches = true;

                if (matches) {
                    btn.classList.add('active');
                    btn.style.fontWeight = 'bold';
                    btn.style.opacity = '1';
                } else {
                    btn.classList.remove('active');
                    btn.style.fontWeight = 'normal';
                }
            });

            renderStage3();
            updateMetrics();
        };

        const statusMap = ['todos', 'aberta', 'programada', 'parcial', 'atendida', 'parada'];
        const botoes = document.querySelectorAll('.filter-pill, .btn-filter, [data-filter], button');
        
        botoes.forEach(btn => {
            const texto = btn.innerText.toLowerCase().trim();
            statusMap.forEach(st => {
                if (texto.includes(st)) {
                    btn.style.cursor = 'pointer';
                    btn.addEventListener('click', () => window.aplicarFiltroStatus(st));
                }
            });
        });

        const cardMapping = [
            { id: 'count-aberta', filter: 'aberta' },
            { id: 'count-programada', filter: 'programada' },
            { id: 'count-parcial', filter: 'parcial' },
            { id: 'count-atendida', filter: 'atendida' },
            { id: 'count-parada', filter: 'parada' }
        ];

        cardMapping.forEach(item => {
            const el = document.getElementById(item.id);
            if (el) {
                const cardBox = el.closest('div[style*="border"], .card, .metric-card') || el.parentElement;
                if (cardBox) {
                    cardBox.style.cursor = 'pointer';
                    cardBox.addEventListener('click', () => window.aplicarFiltroStatus(item.filter));
                }
            }
        });
    }

    // 4. LISTENERS DE EVENTOS DOM
    if (DOM.loginForm) {
        DOM.loginForm.addEventListener('submit', async (e) => { 
            e.preventDefault(); 
            DOM.loginError.style.display = 'none'; 
            try { 
                await AuthManager.login(DOM.loginEmail.value.trim().toLowerCase(), DOM.loginPass.value.trim()); 
                await initSession(); 
            } catch (err) { 
                DOM.loginError.innerText = err.message; 
                DOM.loginError.style.display = 'block'; 
            } 
        });
    }

    if (DOM.btnLogout) DOM.btnLogout.addEventListener('click', () => AuthManager.logout());

    // NAVEGAÇÃO DE TABS
    document.querySelectorAll('.tab-button').forEach(tab => { 
        tab.addEventListener('click', () => { 
            if (tab.disabled) return; 
            document.querySelectorAll('.tab-button').forEach(b => b.classList.remove('active')); 
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active')); 
            tab.classList.add('active'); 
            const target = document.getElementById(tab.getAttribute('data-tab')); 
            if(target) target.classList.add('active'); 
        }); 
    });

    // PARSER DE PLANILHA EXCEL
    if (DOM.dropZone) DOM.dropZone.addEventListener('click', () => DOM.fileInput.click()); 
    if (DOM.fileInput) {
        DOM.fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0]; 
            if (!file) return; 
            const reader = new FileReader(); 
            reader.onload = async function(event) { 
                const data = new Uint8Array(event.target.result); 
                const workbook = XLSX.read(data, { type: 'array' }); 
                const sheet = workbook.Sheets[workbook.SheetNames[0]]; 
                const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1 }); 
                await processMatrix(matrix); 
            }; 
            reader.readAsArrayBuffer(file);
        });
    }

    async function processMatrix(matrix) { 
        if (!matrix || matrix.length <= 1) {
            return Swal.fire({
                title: 'Planilha Inválida',
                text: 'A planilha informada está vazia ou é inválida.',
                icon: 'error',
                confirmButtonColor: '#ef4444'
            });
        }
        
        const listaProdutosExistentes = await StockService.fetchProdutosExistentes();

        let headerRowIdx = -1; 
        for (let r = 0; r < matrix.length; r++) { 
            const rowStr = matrix[r].map(cell => String(cell || '').toLowerCase()).join(' '); 
            if (rowStr.includes('codigo') || rowStr.includes('produto')) { 
                headerRowIdx = r; 
                break; 
            } 
        } 

        if (headerRowIdx === -1) {
            return Swal.fire({
                title: 'Cabeçalho Não Encontrado',
                text: 'Não foi possível identificar as colunas da planilha.',
                icon: 'error',
                confirmButtonColor: '#ef4444'
            });
        }

        const headers = matrix[headerRowIdx].map(h => String(h || '').trim()); 

        let colDisp1 = headers.findIndex(h => h.toLowerCase() === 'est disponivel');
        let colDisp2 = headers.findIndex(h => h.toLowerCase() === 'est disponivel2');
        let colDisp3 = headers.findIndex(h => h.toLowerCase() === 'est disponivel3');

        let colMin1 = headers.findIndex(h => h.toLowerCase() === 'est minimo');
        let colMin2 = headers.findIndex(h => h.toLowerCase() === 'est minimo2');
        let colMin3 = headers.findIndex(h => h.toLowerCase() === 'est minimo3');

        if (colMin1 === -1) colMin1 = 3;
        if (colMin2 === -1) colMin2 = 4;
        if (colMin3 === -1) colMin3 = 5;

        if (colDisp1 === -1) colDisp1 = 12; 
        if (colDisp2 === -1) colDisp2 = 13; 
        if (colDisp3 === -1) colDisp3 = 14; 

        state.produtosImportados = []; 
        state.itensSelecionadosDiag.clear();

        for (let i = headerRowIdx + 1; i < matrix.length; i++) { 
            const row = matrix[i]; 
            if (!row || row.length <= 1) continue; 
            
            const produto = row[1] ? String(row[1]).trim() : ''; 
            if (!produto) continue; 

            const valDisp1 = StockUtils.parseMetricCellValue(row[colDisp1]);
            const valDisp2 = StockUtils.parseMetricCellValue(row[colDisp2]);
            const valDisp3 = StockUtils.parseMetricCellValue(row[colDisp3]);

            const valMin1 = StockUtils.parseMetricCellValue(row[colMin1]);
            const valMin2 = StockUtils.parseMetricCellValue(row[colMin2]);
            const valMin3 = StockUtils.parseMetricCellValue(row[colMin3]);

            const sugestao = StockUtils.calcularSugestaoEUnidade(
                valDisp1, valDisp2, valDisp3,
                valMin1, valMin2, valMin3
            );

            state.produtosImportados.push({ 
                id: `TEMP-${i}-${Math.floor(Math.random() * 10000)}`, 
                produto: produto, 
                valUnidade: valDisp1.texto,
                valCaixa: valDisp2.texto,
                valPacote: valDisp3.texto,
                quantidade: sugestao.textoFormatado, 
                tem_duplicidade: listaProdutosExistentes.includes(produto.toUpperCase()) 
            }); 
        } 

        renderStage1_Sincronizado(); 
        const tabDiag = document.querySelector('[data-tab="tab-diagnostico"]'); 
        if(tabDiag) tabDiag.click(); 

        Swal.fire({
            title: 'Importação Concluída!',
            text: `${state.produtosImportados.length} produtos carregados com sucesso.`,
            icon: 'success',
            confirmButtonColor: '#1e3a8a'
        });
    }

    // AVANÇAR E CONVERTER EM ORDEM
    if(DOM.btnAvancarPlan) { 
        DOM.btnAvancarPlan.addEventListener('click', async () => { 
            if(state.itensSelecionadosDiag.size === 0) {
                return Swal.fire({
                    title: 'Nenhum item selecionado',
                    text: 'Selecione ao menos um produto na tabela.',
                    icon: 'warning',
                    confirmButtonColor: '#1e3a8a'
                });
            }
            
            const itensParaInserir = []; 
            for(let idTemp of state.itensSelecionadosDiag) { 
                const p = state.produtosImportados.find(prod => prod.id === idTemp); 
                if(p) { 
                    const inputQtd = document.getElementById(`qtd-diag-${idTemp}`); 
                    let novaQtd = inputQtd ? inputQtd.value.trim() : p.quantidade; 
                    
                    const dataHoraEntrada = new Date().toISOString();

                    itensParaInserir.push({ 
                        id: `OA-${Math.floor(100000 + Math.random() * 900000)}`, 
                        produto: p.produto, 
                        valUnidade: p.valUnidade,
                        valCaixa: p.valCaixa,
                        valPacote: p.valPacote,
                        quantidade: novaQtd, 
                        responsavel: '', 
                        destino: 'sp', 
                        tipo: 'estoque', 
                        status: 'planejamento', 
                        solicitado: false,
                        created_at: dataHoraEntrada
                    }); 
                } 
            } 

            if(itensParaInserir.length > 0) { 
                try { 
                    await StockService.insertOrdens(itensParaInserir); 
                    state.produtosImportados = []; 
                    state.itensSelecionadosDiag.clear(); 
                    await carregarOrdensDoBanco(); 
                    const tabPlan = document.querySelector('[data-tab="tab-planejamento"]'); 
                    if(tabPlan) tabPlan.click(); 
                } catch(err) { 
                    Swal.fire({
                        title: 'Erro ao Salvar',
                        text: err.message,
                        icon: 'error',
                        confirmButtonColor: '#ef4444'
                    });
                } 
            } 
        }); 
    }

    // CONFIRMAR LOTE DE PLANEJAMENTO E EXPORTAR PDF
    if(DOM.btnGerarLote) { 
        DOM.btnGerarLote.addEventListener('click', async () => { 
            const checkboxes = DOM.containerPlan.querySelectorAll('.select-item-plan:checked'); 
            if(checkboxes.length === 0) {
                return Swal.fire({
                    title: 'Atenção',
                    text: 'Selecione ao menos um produto.',
                    icon: 'warning',
                    confirmButtonColor: '#1e3a8a'
                });
            }

            const idsConfirmados = [];

            for(let cb of checkboxes) { 
                const idOrdem = cb.getAttribute('data-id'); 
                const resp = document.getElementById(`target-resp-${idOrdem}`)?.value || 'Operador Geral'; 
                const qtd = document.getElementById(`qtd-plan-${idOrdem}`)?.value || '0'; 
                const dest = document.getElementById(`plan-destino-${idOrdem}`)?.value || 'sp'; 
                const tipo = document.getElementById(`plan-tipo-${idOrdem}`)?.value || 'estoque'; 

                await StockService.updateOrdemStatus(idOrdem, { 
                    status: 'aberta', 
                    responsavel: resp, 
                    destino: dest, 
                    tipo: tipo, 
                    quantidade: qtd, 
                    solicitado: true
                }); 

                idsConfirmados.push(idOrdem);
            } 

            await carregarOrdensDoBanco(); 

            const ordensTarget = state.ordensAbastecimento.filter(o => idsConfirmados.includes(o.id)); 
            if (ordensTarget.length > 0) {
                await PDFService.generateSupplyReport(ordensTarget, state.currentUserRole, state.base64LogoCache);
            }

            const tabCont = document.querySelector('[data-tab="tab-controle"]'); 
            if(tabCont) tabCont.click(); 

            Swal.fire({
                title: 'Lote Confirmado!',
                text: 'Relatório PDF gerado e ordens enviadas com sucesso.',
                icon: 'success',
                confirmButtonColor: '#1e3a8a'
            });
        }); 
    }

    // BOTÃO PARA EXPORTAR PDF NA ABA DE MONITORAMENTO/CONTROLE
    if (DOM.btnExportarPdfControle) {
        DOM.btnExportarPdfControle.addEventListener('click', async () => {
            const cbs = document.querySelectorAll('.select-item-controle:checked');
            if (cbs.length === 0) {
                return Swal.fire({
                    title: 'Atenção',
                    text: 'Selecione ao menos uma ordem na tabela para baixar o PDF.',
                    icon: 'warning',
                    confirmButtonColor: '#1e3a8a'
                });
            }

            const idsSelecionados = Array.from(cbs).map(cb => cb.getAttribute('data-id'));
            const ordensParaPDF = state.ordensAbastecimento.filter(o => idsSelecionados.includes(o.id));

            if (ordensParaPDF.length > 0) {
                await PDFService.generateSupplyReport(ordensParaPDF, state.currentUserRole, state.base64LogoCache);
            }
        });
    }

    // BARRAS DE PESQUISA
    if (DOM.searchInputDiag) {
        DOM.searchInputDiag.addEventListener('input', () => renderStage1_Sincronizado());
    }

    if (DOM.searchInputPlan) {
        DOM.searchInputPlan.addEventListener('input', () => renderStage2_Sincronizado());
    }

    if (DOM.searchInputControle) { 
        DOM.searchInputControle.addEventListener('input', () => {
            renderStage3();
            updateMetrics();
        });
    }

    // Inicializar sessão
    initSession();
});