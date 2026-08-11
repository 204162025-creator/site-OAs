/**
 * PDF Generation Service Module
 * @module PDFService
 */

export const PDFService = {
    /**
     * Gera e baixa o relatório PDF com o layout corporativo e o carimbo redondo
     * @param {Array} ordens - Lista de ordens de abastecimento selecionadas
     * @param {string} role - Perfil do usuário logado
     * @param {string|null} logoBase64 - Logo/Carimbo em Base64
     */
    async generateSupplyReport(ordens, role, logoBase64) {
        if (!window.jspdf) {
            alert("Biblioteca jsPDF não carregada no navegador.");
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

        // Header / Renderização do Carimbo
        if (logoBase64) {
            try {
                const tamanhoLogo = 30;
                const xPosLogo = 259; 
                doc.addImage(logoBase64, 'PNG', xPosLogo, 4, tamanhoLogo, tamanhoLogo);
            } catch (e) {
                console.warn("Erro ao desenhar o carimbo no PDF:", e);
            }
        }

        // Título alinhado à margem esquerda
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(30, 58, 138); // #1e3a8a
        doc.text("RELATÓRIO DE ORDENS DE ABASTECIMENTO", 8, 14);
        
        doc.setFontSize(8.5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(100, 116, 139); // #64748b
        doc.text(`Emissão: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} | Total de Registros: ${ordens.length}`, 8, 19);

        // Cabeçalhos da Tabela
        const tableColumn = [
            "Nº OA", 
            "DESCRIÇÃO DO MATERIAL / PRODUTO", 
            "FOLGA DE ESTOQUE", 
            "QTD. SOLIC.", 
            "DESTINO", 
            "TIPO OA's", 
            "RESPONSÁVEL"
        ];
        
        // Formatação das Linhas
        const tableRows = ordens.map(item => {
            const unidadesFormatadas = [
                `Unid 1: ${item.valUnidade || 'N/A'}`,
                `Unid 2: ${item.valCaixa || 'N/A'}`,
                `Unid 3: ${item.valPacote || 'N/A'}`
            ].join('\n');

            return [
                item.id,
                item.produto,
                unidadesFormatadas,
                item.quantidade,
                (item.destino || 'sp').toUpperCase(),
                item.tipo === 'pedido' ? 'PEDIDO' : 'ESTOQUE',
                item.responsavel || 'Não Identificado'
            ];
        });

        // Configuração Otimizada da Tabela
        doc.autoTable({
            head: [tableColumn],
            body: tableRows,
            startY: 32,
            margin: { left: 8, right: 8, top: 8, bottom: 12 }, // Dá espaço para o rodapé
            theme: 'grid',
            styles: {
                fontSize: 8,
                cellPadding: 2,
                valign: 'middle',
                overflow: 'linebreak'
            },
            headStyles: {
                fillColor: [30, 58, 138], // #1e3a8a
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                halign: 'center',
                cellPadding: 2.5
            },
            columnStyles: {
                0: { cellWidth: 22, halign: 'center', fontStyle: 'bold' }, // Nº OA
                1: { cellWidth: 'auto' },                                 // PRODUTO
                2: { cellWidth: 42, fontSize: 7.5 },                      // Folga de Estoque
                3: { cellWidth: 22, halign: 'center', fontStyle: 'bold' }, // Qtd Solic.
                4: { cellWidth: 18, halign: 'center' },                   // Destino
                5: { cellWidth: 25, halign: 'center' },                   // Classificação
                6: { cellWidth: 28 }                                      // Responsável
            },
            alternateRowStyles: {
                fillColor: [248, 250, 252]
            },
            rowPageBreak: 'avoid'
        });

        // 🔢 ADICIONA A NUMERAÇÃO DAS PÁGINAS NO RODAPÉ DE TODAS AS FOLHAS
        const totalPages = doc.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            doc.setTextColor(100, 116, 139); // #64748b
            
            // Posição vertical: 204mm (perto da borda inferior da folha A4 em Landscape de 210mm)
            // Posição horizontal: 289mm (canto direito)
            doc.text(`Página ${i} de ${totalPages}`, 289, 204, { align: 'right' });
        }

        // Nome do Arquivo
        const dataFormatada = new Date().toISOString().slice(0, 10);
        doc.save(`Ordem_Abastecimento_${dataFormatada}.pdf`);
    }
};