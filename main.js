/**
 * Gestione Casa - Detailed Category Budgeting
 * v29 - Multiple Budget Definitions Support
 */

// 1. GLOBAL NAVIGATION & UTILS
window.switchTab = function (id) {
    const sections = document.querySelectorAll('.view-section');
    sections.forEach(s => { s.classList.add('hidden'); s.classList.remove('active'); });

    const target = document.getElementById(`view-${id}`);
    if (target) { target.classList.remove('hidden'); target.classList.add('active'); }

    const navs = document.querySelectorAll('.nav-item, .nav-btn, .bottom-nav .nav-item');
    navs.forEach(n => n.classList.remove('active'));

    document.querySelectorAll(`[data-tab="${id}"]`).forEach(n => n.classList.add('active'));
    document.querySelectorAll('.bottom-nav .nav-item').forEach(btn => {
        if (btn.getAttribute('onclick')?.includes(`'${id}'`)) btn.classList.add('active');
    });

    if (window.UI_REFRESH) window.UI_REFRESH();
};

document.addEventListener('DOMContentLoaded', () => {

    const Store = {
        STORAGE_KEY: 'gestione-casa-money-lover-v1',
        ALT_KEYS: ['money-mgr-v1', 'gestione-casa-v1', 'gestione-casa-transactions'],

        data: {
            transactions: [],
            accounts: [],
            groups: [],
            categories: [],
            budgets: [],
            recurring: [],
            budgetSettings: {
                startDate: '', // 'YYYY-MM-DD'
                endDate: '',   // 'YYYY-MM-DD'
                totalAmount: 1000,
                categoryBudgets: {} // { categoryId: amount }
            }
        },

        init() {
            try {
                const keys = [this.STORAGE_KEY, ...this.ALT_KEYS];
                let allTrx = [], allAcc = [], allGrp = [], allCat = [], allRec = [], allBud = [];

                // Load primary data
                const raw = localStorage.getItem(this.STORAGE_KEY);
                let primaryData = raw ? JSON.parse(raw) : null;

                // Migration: Only if primary is empty or missing structure
                if (!primaryData || !primaryData.transactions || primaryData.transactions.length === 0) {
                    this.ALT_KEYS.forEach(key => {
                        if (primaryData && primaryData.transactions && primaryData.transactions.length > 0) return;
                        const altRaw = localStorage.getItem(key);
                        if (!altRaw) return;
                        try {
                            const parsed = JSON.parse(altRaw);
                            if (Array.isArray(parsed)) {
                                allTrx = allTrx.concat(parsed);
                            } else if (parsed && typeof parsed === 'object') {
                                if (Array.isArray(parsed.transactions)) allTrx = allTrx.concat(parsed.transactions);
                                if (Array.isArray(parsed.accounts)) allAcc = allAcc.concat(parsed.accounts);
                                if (Array.isArray(parsed.groups)) allGrp = allGrp.concat(parsed.groups);
                                if (Array.isArray(parsed.categories)) allCat = allCat.concat(parsed.categories);
                                if (Array.isArray(parsed.recurring)) allRec = allRec.concat(parsed.recurring);
                                if (Array.isArray(parsed.budgets)) allBud = allBud.concat(parsed.budgets);
                            }
                        } catch (e) { }
                    });
                } else {
                    allTrx = primaryData.transactions || [];
                    allAcc = primaryData.accounts || [];
                    allGrp = primaryData.groups || [];
                    allCat = primaryData.categories || [];
                    allRec = primaryData.recurring || [];
                    allBud = primaryData.budgets || [];
                }

                // Deduplicate transactions by content hash
                const seenTrx = new Set();
                this.data.transactions = allTrx.filter(t => {
                    if (!t) return false;
                    const hash = `${t.type}|${t.amount}|${String(t.date).split('T')[0]}|${t.description}`.toLowerCase();
                    if (seenTrx.has(hash)) return false;
                    seenTrx.add(hash);
                    return t && t.id;
                });

                // Deduplicate recurring rules by content
                const seenRec = new Set();
                this.data.recurring = allRec.filter(r => {
                    if (!r) return false;
                    const hash = `${r.categoryId}|${r.amount}|${r.description}`.toLowerCase();
                    if (seenRec.has(hash)) return false;
                    seenRec.add(hash);
                    return r.id;
                });

                // Deduplicate others by name
                const dedupeByName = (arr) => {
                    const seen = new Set();
                    return arr.filter(i => {
                        if (!i || !i.name) return false;
                        const n = i.name.toLowerCase().trim();
                        if (seen.has(n)) return false;
                        seen.add(n);
                        return true;
                    });
                };

                this.data.accounts = dedupeByName(allAcc);
                this.data.groups = dedupeByName(allGrp);
                this.data.categories = dedupeByName(allCat);
                this.data.budgets = Array.isArray(allBud) ? allBud : [];

                if (this.data.accounts.length === 0) {
                    this.data.accounts = [
                        { id: 'acc_cash', name: 'Contanti', balance: 0, icon: 'fa-wallet', color: '#27ae60' },
                        { id: 'acc_bank', name: 'Conto Banca', balance: 0, icon: 'fa-university', color: '#2c3e50' }
                    ];
                }

                // MIGRATION: Ensure all objects have a color based on their icon
                const applyColors = (arr) => {
                    arr.forEach(item => {
                        if (!item.color) {
                            const iconData = ICONS_LIST.find(i => i.icon === item.icon);
                            item.color = iconData ? iconData.color : '#666';
                        }
                    });
                };
                applyColors(this.data.accounts);
                applyColors(this.data.groups);
                applyColors(this.data.categories);

                this.recalculateBalances();
                this.checkRecurring();
                this.save();
                UI.updateAll();

                window.switchTab('transactions');
            } catch (err) { console.error("Store Init error", err); }
        },

        save() { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.data)); },

        recalculateBalances() {
            this.data.accounts.forEach(a => a.balance = 0);
            this.data.transactions.forEach(t => {
                const amt = parseFloat(t.amount) || 0;
                const acc = this.data.accounts.find(a => a.id === t.accountId);
                if (acc) {
                    if (t.type === 'income') acc.balance += amt;
                    else if (t.type === 'expense') acc.balance -= amt;
                    else if (t.type === 'transfer') {
                        acc.balance -= amt;
                        const dest = this.data.accounts.find(a => a.id === t.toAccountId);
                        if (dest) dest.balance += amt;
                    }
                }
            });
        },

        checkRecurring() {
            const today = new Date(); today.setHours(0, 0, 0, 0);
            let added = false;
            let indicesToRemove = [];

            this.data.recurring.forEach((r, idx) => {
                if (!r.nextDueDate) return;
                let next = new Date(r.nextDueDate);

                while (today >= next) {
                    // Critical: Check if this specific occurrence was already added
                    const occurrenceDate = next.toISOString().split('T')[0];
                    const alreadyExists = this.data.transactions.some(t =>
                        t.type === (r.type || 'expense') &&
                        t.amount == r.amount &&
                        t.date.split('T')[0] === occurrenceDate &&
                        t.category === r.categoryId &&
                        t.description.includes(r.description)
                    );

                    if (!alreadyExists) {
                        this.data.transactions.unshift({
                            id: 'auto_' + Date.now() + Math.random(),
                            type: r.type || 'expense',
                            amount: r.amount,
                            description: r.description + ' (Ricorrente)',
                            date: next.toISOString(),
                            accountId: r.accountId,
                            category: r.categoryId
                        });
                        added = true;
                    }

                    if (r.repeat) {
                        next.setMonth(next.getMonth() + 1);
                        r.nextDueDate = next.toISOString();
                    } else {
                        indicesToRemove.push(idx);
                        break;
                    }
                }
            });

            if (indicesToRemove.length > 0) {
                this.data.recurring = this.data.recurring.filter((_, idx) => !indicesToRemove.includes(idx));
            }
            if (added || indicesToRemove.length > 0) {
                this.recalculateBalances();
                this.save();
            }
        }
    };

    const UI = {
        editingId: null,

        formatCurrency(v) { return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(parseFloat(v) || 0); },

        updateAll() {
            try {
                this.populateOptions();
                const trxs = Store.data.transactions;
                const inc = trxs.filter(t => t.type === 'income').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                const exp = trxs.filter(t => t.type === 'expense').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                const bal = Store.data.accounts.reduce((s, a) => s + (parseFloat(a.balance) || 0), 0);

                const now = new Date();
                const plannedValue = Store.data.recurring.reduce((sum, r) => {
                    if (!r.nextDueDate) return sum;
                    const d = new Date(r.nextDueDate);
                    if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) return sum + (parseFloat(r.amount) || 0);
                    return sum;
                }, 0);

                const elBal = document.getElementById('total-balance');
                const elInc = document.getElementById('total-income');
                const elExp = document.getElementById('total-expense');
                const elPla = document.getElementById('total-planned');

                if (elBal) elBal.textContent = this.formatCurrency(bal);
                if (elInc) elInc.textContent = this.formatCurrency(inc);
                if (elExp) elExp.textContent = this.formatCurrency(exp);
                if (elPla) elPla.textContent = this.formatCurrency(plannedValue);

                this.renderTimeline();
                this.renderAccounts();
                this.renderCategories();
                this.renderRecurring();
                this.renderBudget();
                this.renderMultiBudgetSettings();
            } catch (e) { console.error("UI error", e); }
        },

        populateOptions() {
            const sels = ['account-id', 'to-account-id', 'category', 'rec-account-id', 'rec-category', 'budget-cat-select'];
            const accs = Store.data.accounts.map(a => `<option value="${a.id}">${a.name}</option>`).join('');
            const cats = Store.data.groups.map(g => {
                const groupCats = Store.data.categories.filter(c => c.groupId === g.id);
                return `<optgroup label="${g.name}">${groupCats.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}</optgroup>`;
            }).join('');
            sels.forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = id.includes('category') || id.includes('cat') ? cats : accs; });
        },

        renderTimeline() {
            const list = document.getElementById('timeline-list'); if (!list) return;
            list.innerHTML = '';
            if (Store.data.transactions.length === 0) { list.innerHTML = '<div class="empty-state"><i class="fas fa-receipt"></i><p>Nessun movimento</p></div>'; return; }
            const groups = {};
            Store.data.transactions.forEach(t => { const d = String(t.date || '').split('T')[0] || '0000-00-00'; if (!groups[d]) groups[d] = []; groups[d].push(t); });
            Object.keys(groups).sort((a, b) => new Date(b) - new Date(a)).forEach(date => {
                const dayDiv = document.createElement('div');
                dayDiv.className = 'day-group';
                let html = `<div class="day-header"><span class="day-date">${new Date(date).toLocaleDateString()}</span></div>`;
                groups[date].forEach(t => {
                    const type = String(t.type || 'expense').toLowerCase();
                    const isTransfer = type === 'transfer';
                    const cat = isTransfer ? { name: 'Giroconto', icon: 'fa-right-left', color: 'var(--transfer-color)' } : Store.data.categories.find(c => c.id === t.category);

                    html += `<div class="transaction-item" data-type="${type}">
                        <div class="t-row-main">
                            <div class="t-col-icon"><i class="fas ${cat ? cat.icon : 'fa-receipt'}" style="color:${cat?.color || '#666'};"></i></div>
                            <div class="t-col-category">${cat ? cat.name : 'Altro'}</div>
                            <div class="t-col-amount" style="margin-left:auto; font-weight:700;">${this.formatCurrency(t.amount)}</div>
                            <div class="item-actions" style="margin-left:15px;">
                                <button onclick="window.editTrx('${t.id}')" class="t-action-btn edit"><i class="fas fa-pen"></i></button>
                                <button onclick="window.delTrx('${t.id}')" class="t-action-btn delete"><i class="fas fa-trash"></i></button>
                            </div>
                        </div>
                        <div class="t-row-note">${t.description || ''}</div>
                    </div>`;
                });
                dayDiv.innerHTML = html; list.appendChild(dayDiv);
            });
        },

        renderAccounts() {
            const list = document.getElementById('accounts-full-list'); if (!list) return;
            list.innerHTML = Store.data.accounts.map(acc => `
                <li class="list-item">
                    <div style="display:flex; align-items:center;">
                        <div style="width:40px; height:40px; border-radius:50%; background:#f1f5f9; display:flex; align-items:center; justify-content:center; margin-right:15px; color:${acc.color || 'var(--primary-color)'};">
                            <i class="fas ${acc.icon || 'fa-university'}"></i>
                        </div>
                        <span style="font-weight:500;">${acc.name}</span>
                    </div>
                    <div style="display:flex; align-items:center;">
                        <span style="font-weight:700; color:var(--primary-color); margin-right:15px;">${this.formatCurrency(acc.balance)}</span>
                        <div class="item-actions">
                            <button class="action-btn" data-action="edit-account" data-id="${acc.id}" style="color:#3498db; margin-right:10px;"><i class="fas fa-pen"></i></button>
                            <button class="action-btn" data-action="delete-account" data-id="${acc.id}" style="color:#e74c3c;"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>
                </li>
            `).join('');
        },

        renderCategories() {
            const list = document.getElementById('categories-full-list'); if (!list) return;
            list.innerHTML = Store.data.groups.map(g => {
                const groupCats = Store.data.categories.filter(c => c.groupId === g.id);
                return `
                <div style="margin-bottom:20px; background:white; border-radius:12px; padding:15px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; padding-bottom:10px; border-bottom:1px solid #eee;">
                        <div style="font-weight:700; color:${g.color || 'var(--primary-color)'};">
                             <i class="fas ${g.icon}" style="margin-right:8px;"></i> ${g.name}
                        </div>
                        <div>
                            <button class="action-btn" data-action="add-category" data-group-id="${g.id}" title="Aggiungi Sottocategoria" style="color:var(--primary-color); margin-right:15px;"><i class="fas fa-plus-circle"></i></button>
                            <button class="action-btn" data-action="edit-group" data-id="${g.id}" style="color:#3498db; margin-right:15px;"><i class="fas fa-pen"></i></button>
                            <button class="action-btn" data-action="delete-group" data-id="${g.id}" style="color:#e74c3c;"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>
                    <div style="padding-left:10px;">
                        ${groupCats.map(c => `
                            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f9f9f9;">
                                <span><i class="fas ${c.icon}" style="margin-right:10px; width:20px; color:${c.color || '#666'}; text-align:center;"></i> ${c.name}</span>
                                <div class="item-actions">
                                    <button class="action-btn" data-action="edit-category" data-id="${c.id}" style="color:#3498db; margin-right:8px;"><i class="fas fa-pen"></i></button>
                                    <button class="action-btn" data-action="delete-category" data-id="${c.id}" style="color:#ccc;"><i class="fas fa-times"></i></button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>`;
            }).join('');
        },

        renderRecurring() {
            const el = document.getElementById('recurring-list'); if (!el) return;
            if (Store.data.recurring.length === 0) { el.innerHTML = '<div class="empty-state"><i class="fas fa-clock"></i><p>Nessuna spesa ricorrente attiva</p></div>'; return; }
            el.innerHTML = Store.data.recurring.map(r => {
                const cat = Store.data.categories.find(c => c.id === r.categoryId);
                return `
                <div class="list-item">
                    <div style="display:flex; align-items:center;">
                        <div style="width:36px; height:36px; border-radius:50%; background:#f1f5f9; display:flex; align-items:center; justify-content:center; margin-right:12px; color:${cat?.color || '#666'};">
                            <i class="fas ${cat ? cat.icon : 'fa-clock'}"></i>
                        </div>
                        <div>
                            <div style="font-weight:500;">${r.description}</div>
                            <div style="font-size:0.8rem; color:#95a5a6;">${cat ? cat.name : '-'} • Prossima: ${new Date(r.nextDueDate).toLocaleDateString()}${r.repeat ? ' • [Mensile]' : ''}</div>
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-weight:bold; color:var(--expense-color);">${this.formatCurrency(r.amount)}</div>
                        <div class="item-actions">
                            <button onclick="window.editRec('${r.id}')" style="color:#3498db; background:none; border:none; cursor:pointer; margin-right:10px;"><i class="fas fa-pen"></i></button>
                            <button onclick="window.delRec('${r.id}')" style="color:#e74c3c; background:none; border:none; cursor:pointer;"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>
                </div>`;
            }).join('');
        },

        // --- ENHANCED BUDGET RENDERING (v27) ---
        renderBudget() {
            const cardEl = document.getElementById('current-budget-card');
            const historyEl = document.getElementById('budget-history-list');
            if (!cardEl || !historyEl) return;

            const periods = this.getBudgetPeriods();
            const current = periods[0];
            const history = periods.slice(1);

            const currentTrxs = Store.data.transactions
                .filter(t => t.type === 'expense' && new Date(t.date) >= current.start && new Date(t.date) <= current.end);

            const totalSpentOverall = currentTrxs.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
            const settings = current.settings || {}; // Source settings for this period
            const catBudgets = settings.categoryBudgets || {};
            const assignedCatIds = Object.keys(catBudgets);
            const allocatedSum = assignedCatIds.reduce((s, id) => s + (parseFloat(catBudgets[id]) || 0), 0);
            const remainderBudget = Math.max(0, current.limit - allocatedSum);

            // Build Current Card HTML
            let html = `
                <div class="summary-box" style="margin:0; padding:20px; text-align:left; background:white; border: 1px solid #eee; box-shadow: 0 4px 6px rgba(0,0,0,0.05); border-radius:16px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:15px;">
                        <div>
                            <span style="font-weight:700; color:#333; font-size:1.1rem;">Periodo Corrente</span>
                            <div style="font-size:0.8rem; color:#999; margin-top:2px;">${current.start.toLocaleDateString('it-IT')} - ${current.end.toLocaleDateString('it-IT')}</div>
                        </div>
                        <span style="background:var(--primary-color); color:white; padding:4px 10px; border-radius:12px; font-size:0.75rem; font-weight:700; height:fit-content;">ATTIVO</span>
                    </div>
                    
                    <!-- Main Total Bar -->
                    <div style="margin-bottom:25px;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:8px;">
                            <span style="font-size:1.6rem; font-weight:700; color: #333;">${this.formatCurrency(current.limit - totalSpentOverall)}</span>
                            <span style="font-size:0.9rem; color:#666;">rimasti di ${this.formatCurrency(current.limit)}</span>
                        </div>
                        <div style="width:100%; height:14px; background:#f1f5f9; border-radius:10px; overflow:hidden;">
                            <div style="width:${Math.min(100, (totalSpentOverall / current.limit) * 100)}%; height:100%; background:${totalSpentOverall > current.limit ? '#e74c3c' : 'var(--primary-color)'}; transition: width 0.3s ease;"></div>
                        </div>
                        <div style="margin-top:8px; font-size:0.85rem; color:#999; display:flex; justify-content:space-between;">
                            <span>Totale Speso: ${this.formatCurrency(totalSpentOverall)}</span>
                            <span>${Math.round((totalSpentOverall / current.limit) * 100)}%</span>
                        </div>
                    </div>

                    <!-- Details Section -->
                    <div style="border-top:1px solid #f1f5f9; padding-top:15px;">
                        <span style="font-size:0.9rem; font-weight:700; color:#666; display:block; margin-bottom:15px;">Dettaglio Budget</span>
            `;

            let spentInAllocated = 0;

            // Render Allocated Bars
            assignedCatIds.forEach(catId => {
                const catLimit = catBudgets[catId];
                const catTrxs = currentTrxs.filter(t => t.category === catId);
                const catSpent = catTrxs.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                spentInAllocated += catSpent;
                const cat = Store.data.categories.find(c => c.id === catId);
                const catName = cat ? cat.name : 'Sconosciuta';
                const catPercent = Math.min(100, (catSpent / catLimit) * 100);

                html += `
                    <div style="margin-bottom:15px;">
                        <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:5px;">
                            <span style="font-weight:600; color:#444;"><i class="fas ${cat?.icon || 'fa-tag'}" style="margin-right:5px; font-size:0.7rem; color:${cat?.color || '#666'};"></i> ${catName}</span>
                            <span style="font-weight:700; color:${catSpent > catLimit ? '#e74c3c' : '#333'}">${this.formatCurrency(catSpent)} / ${this.formatCurrency(catLimit)}</span>
                        </div>
                        <div style="width:100%; height:8px; background:#f1f5f9; border-radius:10px; overflow:hidden;">
                            <div style="width:${catPercent}%; height:100%; background:${catSpent > catLimit ? '#e74c3c' : (cat?.color || '#3498db')};"></div>
                        </div>
                    </div>
                `;
            });

            // "RESTO" (Other Categories)
            const spentInRemainder = totalSpentOverall - spentInAllocated;
            const remainderPercent = Math.min(100, (spentInRemainder / remainderBudget) * 100) || 0;

            html += `
                <div style="margin-bottom:15px; padding:10px; background:#f8fafc; border-radius:12px; border:1px dashed #cbd5e1;">
                    <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:5px;">
                        <span style="font-weight:700; color:#475569;"><i class="fas fa-layer-group" style="margin-right:5px;"></i> Resto (Altre Categ.)</span>
                        <span style="font-weight:700; color:${spentInRemainder > remainderBudget ? '#e74c3c' : '#475569'}">${this.formatCurrency(spentInRemainder)} / ${this.formatCurrency(remainderBudget)}</span>
                    </div>
                    <div style="width:100%; height:8px; background:#e2e8f0; border-radius:10px; overflow:hidden;">
                        <div style="width:${remainderPercent}%; height:100%; background:${spentInRemainder > remainderBudget ? '#e74c3c' : '#64748b'};"></div>
                    </div>
                </div>
            `;

            html += `</div></div>`;
            cardEl.innerHTML = html;

            // Simplified History UI
            if (history.length === 0) {
                historyEl.innerHTML = '<p style="text-align:center; color:#ccc; padding:20px;">Nessun periodo precedente</p>';
            } else {
                historyEl.innerHTML = `
                    <div style="background:white; border-radius:16px; border:1px solid #eee; overflow:hidden;">
                        ${history.map((p, idx) => {
                    const pSpent = Store.data.transactions
                        .filter(t => t.type === 'expense' && new Date(t.date) >= p.start && new Date(t.date) <= p.end)
                        .reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                    const pPercent = Math.round((pSpent / p.limit) * 100) || 0;
                    return `
                            <div style="padding:15px; border-bottom: ${idx === history.length - 1 ? 'none' : '1px solid #f1f5f9'}; display:flex; justify-content:space-between; align-items:center;">
                                <div>
                                    <div style="font-weight:700; color:#333;">${p.label}</div>
                                    <div style="font-size:0.75rem; color:#999;">${p.start.toLocaleDateString('it-IT')} - ${p.end.toLocaleDateString('it-IT')}</div>
                                </div>
                                <div style="text-align:right;">
                                    <div style="font-weight:700; color:${pSpent > p.limit ? '#e74c3c' : '#2ecc71'};">${this.formatCurrency(pSpent)}</div>
                                    <div style="font-size:0.75rem; color:#999;">${pPercent}% del budget</div>
                                </div>
                            </div>`;
                }).join('')}
                    </div>
                `;
            }
        },

        renderMultiBudgetSettings() {
            const listEl = document.getElementById('budget-list-container');
            if (!listEl) return;
            const budgets = Store.data.budgets || [];

            if (budgets.length === 0) {
                listEl.innerHTML = '<p style="text-align:center; color:#999; padding:20px; background:white; border-radius:12px;">Nessun periodo personalizzato definito.</p>';
            } else {
                listEl.innerHTML = budgets.map(b => {
                    const catKeys = Object.keys(b.categoryBudgets || {});
                    const allocatedSum = catKeys.reduce((s, id) => s + (parseFloat(b.categoryBudgets[id]) || 0), 0);
                    const remainder = Math.max(0, b.totalAmount - allocatedSum);

                    let catHtml = `<div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:5px;">`;
                    catKeys.forEach(cid => {
                        const cat = Store.data.categories.find(c => c.id === cid);
                        const name = cat ? cat.name : cid;
                        catHtml += `<span style="font-size:0.7rem; background:#f1f5f9; color:#666; padding:2px 6px; border-radius:4px; border:1px solid #e2e8f0;">${name}: ${this.formatCurrency(b.categoryBudgets[cid])}</span>`;
                    });
                    // Add Resto (Remainder)
                    catHtml += `<span style="font-size:0.7rem; background:#f8fafc; color:#475569; padding:2px 6px; border-radius:4px; border:1px dashed #cbd5e1; font-weight:700;">Resto: ${this.formatCurrency(remainder)}</span>`;
                    catHtml += `</div>`;

                    return `
                    <div style="padding:15px; background:white; border-radius:12px; margin-bottom:10px; border:1px solid #eee; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                            <div>
                                <div style="font-weight:700; color:#333; font-size:0.95rem;">${new Date(b.startDate).toLocaleDateString()} - ${new Date(b.endDate).toLocaleDateString()}</div>
                                <div style="font-size:0.8rem; color:#666; margin-top:3px;">Budget Totale: <span style="font-weight:700; color:var(--primary-color);">${this.formatCurrency(b.totalAmount)}</span></div>
                            </div>
                            <div class="item-actions">
                                <button onclick="window.editBudgetDefinition('${b.id}')" class="icon-btn" style="color:#3498db; margin-right:15px; background:transparent;"><i class="fas fa-pen-to-square"></i></button>
                                <button onclick="window.deleteBudgetDefinition('${b.id}')" class="icon-btn" style="color:#e74c3c; background:transparent;"><i class="fas fa-trash-can"></i></button>
                            </div>
                        </div>
                        ${catHtml}
                    </div>
                `;
                }).join('');
            }
        },

        renderBucketBudgetSettings(catBudgets = {}) {
            const listEl = document.getElementById('budget-cat-list');
            if (!listEl) return;
            const keys = Object.keys(catBudgets);

            if (keys.length === 0) {
                listEl.innerHTML = '<p style="font-size:0.8rem; color:#999; text-align:center;">Nessuna categoria limitata.</p>';
            } else {
                listEl.innerHTML = keys.map(id => {
                    const cat = Store.data.categories.find(c => c.id === id);
                    return `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid #eee;">
                            <span style="font-size:0.85rem;">${cat ? cat.name : id}</span>
                            <div style="display:flex; align-items:center;">
                                <span style="font-weight:700; font-size:0.85rem; margin-right:10px;">${this.formatCurrency(catBudgets[id])}</span>
                                <button onclick="window.removeCatBudgetLocal('${id}')" style="color:#e74c3c; background:none; border:none; cursor:pointer;"><i class="fas fa-times"></i></button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        },

        getBudgetPeriods() {
            const periods = [];
            const now = new Date();
            const allBudgets = Store.data.budgets || [];

            // Sort budgets by startDate DESC
            const sortedBudgets = [...allBudgets].sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

            // ACTIVE: Find budget that contains TODAY, or the most recent one
            let activeIndex = sortedBudgets.findIndex(b => {
                const s = new Date(b.startDate);
                const e = new Date(b.endDate); e.setHours(23, 59, 59);
                return now >= s && now <= e;
            });

            if (activeIndex === -1 && sortedBudgets.length > 0) activeIndex = 0; // Default to most recent

            if (activeIndex !== -1) {
                const b = sortedBudgets[activeIndex];
                const s = new Date(b.startDate);
                const e = new Date(b.endDate); e.setHours(23, 59, 59);
                periods.push({
                    start: s, end: e,
                    label: s.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
                    limit: b.totalAmount,
                    settings: b
                });

                // Add other saved budgets to history
                sortedBudgets.forEach((bOther, idx) => {
                    if (idx === activeIndex) return;
                    const sO = new Date(bOther.startDate);
                    const eO = new Date(bOther.endDate); eO.setHours(23, 59, 59);
                    periods.push({
                        start: sO, end: eO,
                        label: sO.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
                        limit: bOther.totalAmount,
                        settings: bOther
                    });
                });
            }

            // Fallback: If less than 6 periods, add calendar months
            if (periods.length < 6) {
                const fillCount = 6 - periods.length;
                const lastDate = periods.length > 0 ? periods[periods.length - 1].start : now;
                for (let i = 1; i <= fillCount; i++) {
                    const s = new Date(lastDate.getFullYear(), lastDate.getMonth() - i, 1);
                    const e = new Date(lastDate.getFullYear(), lastDate.getMonth() - i + 1, 0, 23, 59, 59);
                    periods.push({
                        start: s, end: e,
                        label: s.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
                        limit: Store.data.budgetSettings?.totalAmount || 1000
                    });
                }
            }

            return periods;
        }
    };

    // --- ICON PICKER ---
    const ICONS_LIST = [
        // Food & Drink (Orange/Yellow)
        { icon: 'fa-utensils', color: '#e67e22' }, { icon: 'fa-shopping-cart', color: '#f1c40f' }, { icon: 'fa-coffee', color: '#6d4c41' },
        { icon: 'fa-pizza-slice', color: '#ff9800' }, { icon: 'fa-hamburger', color: '#ffc107' }, { icon: 'fa-ice-cream', color: '#ff80ab' },
        { icon: 'fa-beer', color: '#ffb300' }, { icon: 'fa-wine-glass', color: '#d32f2f' }, { icon: 'fa-cocktail', color: '#00bcd4' },
        { icon: 'fa-apple-alt', color: '#f44336' }, { icon: 'fa-carrot', color: '#ff9800' }, { icon: 'fa-cookie', color: '#795548' },
        { icon: 'fa-shopping-basket', color: '#4caf50' }, { icon: 'fa-fish', color: '#03a9f4' }, { icon: 'fa-egg', color: '#eee' },
        { icon: 'fa-bacon', color: '#e74c3c' }, { icon: 'fa-bread-slice', color: '#dcb189' }, { icon: 'fa-cheese', color: '#ffc107' },
        { icon: 'fa-candy-cane', color: '#f44336' }, { icon: 'fa-hotdog', color: '#ff5722' },

        // Home & Utilities (Blue/Cyan)
        { icon: 'fa-home', color: '#3498db' }, { icon: 'fa-lightbulb', color: '#f1c40f' }, { icon: 'fa-wifi', color: '#3498db' },
        { icon: 'fa-faucet', color: '#2196f3' }, { icon: 'fa-fire', color: '#ff5722' }, { icon: 'fa-plug', color: '#ffeb3b' },
        { icon: 'fa-trash', color: '#95a5a6' }, { icon: 'fa-couch', color: '#673ab7' }, { icon: 'fa-bed', color: '#3f51b5' },
        { icon: 'fa-shower', color: '#03a9f4' }, { icon: 'fa-toilet', color: '#9e9e9e' }, { icon: 'fa-hammer', color: '#795548' },
        { icon: 'fa-wrench', color: '#757575' }, { icon: 'fa-tools', color: '#7f8c8d' }, { icon: 'fa-broom', color: '#2196f3' },
        { icon: 'fa-key', color: '#ffc107' }, { icon: 'fa-door-open', color: '#795548' }, { icon: 'fa-tv', color: '#2c3e50' },

        // Transport (Grey/Slate)
        { icon: 'fa-car', color: '#7f8c8d' }, { icon: 'fa-bus', color: '#e67e22' }, { icon: 'fa-plane', color: '#2980b9' },
        { icon: 'fa-bicycle', color: '#27ae60' }, { icon: 'fa-gas-pump', color: '#34495e' }, { icon: 'fa-subway', color: '#c0392b' },
        { icon: 'fa-train', color: '#2c3e50' }, { icon: 'fa-ship', color: '#3498db' }, { icon: 'fa-motorcycle', color: '#16a085' },
        { icon: 'fa-taxi', color: '#f1c40f' }, { icon: 'fa-parking', color: '#2980b9' }, { icon: 'fa-road', color: '#7f8c8d' },

        // Health & Pets (Red/Pink/Orange)
        { icon: 'fa-heartbeat', color: '#e74c3c' }, { icon: 'fa-pills', color: '#3498db' }, { icon: 'fa-hospital', color: '#e74c3c' },
        { icon: 'fa-tooth', color: '#3498db' }, { icon: 'fa-medkit', color: '#e74c3c' }, { icon: 'fa-stethoscope', color: '#2c3e50' },
        { icon: 'fa-paw', color: '#d35400' }, { icon: 'fa-dog', color: '#ff9800' }, { icon: 'fa-cat', color: '#795548' },
        { icon: 'fa-bone', color: '#9e9e9e' }, { icon: 'fa-dove', color: '#3498db' }, { icon: 'fa-spider', color: '#000' },

        // Shopping & Fashion (Purple/Magenta)
        { icon: 'fa-tshirt', color: '#9b59b6' }, { icon: 'fa-shopping-bag', color: '#e91e63' }, { icon: 'fa-gem', color: '#00bcd4' },
        { icon: 'fa-shopping-basket', color: '#4caf50' }, { icon: 'fa-store', color: '#3f51b5' }, { icon: 'fa-shoe-prints', color: '#795548' },
        { icon: 'fa-gift', color: '#e74c3c' }, { icon: 'fa-crown', color: '#ffc107' }, { icon: 'fa-glasses', color: '#333' },

        // Leisure & Fun (Various)
        { icon: 'fa-gamepad', color: '#e74c3c' }, { icon: 'fa-music', color: '#9b59b6' }, { icon: 'fa-ticket-alt', color: '#e67e22' },
        { icon: 'fa-glass-cheers', color: '#f1c40f' }, { icon: 'fa-palette', color: '#ff9800' }, { icon: 'fa-movie', color: '#000000' },
        { icon: 'fa-camera', color: '#424242' }, { icon: 'fa-theater-masks', color: '#9c27b0' }, { icon: 'fa-dice', color: '#e74c3c' },
        { icon: 'fa-swimming-pool', color: '#03a9f4' }, { icon: 'fa-football-ball', color: '#795548' }, { icon: 'fa-volleyball-ball', color: '#ffeb3b' },
        { icon: 'fa-mountain', color: '#27ae60' }, { icon: 'fa-sun', color: '#ffc107' }, { icon: 'fa-umbrella', color: '#e91e63' },

        // Tech & Office (Slate/Grey)
        { icon: 'fa-laptop', color: '#34495e' }, { icon: 'fa-briefcase', color: '#8e44ad' }, { icon: 'fa-graduation-cap', color: '#2980b9' },
        { icon: 'fa-book', color: '#d35400' }, { icon: 'fa-pencil-alt', color: '#f39c12' }, { icon: 'fa-chart-line', color: '#27ae60' },
        { icon: 'fa-copy', color: '#7f8c8d' }, { icon: 'fa-print', color: '#2c3e50' }, { icon: 'fa-envelope', color: '#3498db' },
        { icon: 'fa-mobile-alt', color: '#333' }, { icon: 'fa-database', color: '#e74c3c' }, { icon: 'fa-code', color: '#27ae60' },
        { icon: 'fa-folder', color: '#666' }, { icon: 'fa-tag', color: '#666' },

        // Money & Finance (Green/Gold)
        { icon: 'fa-coins', color: '#f1c40f' }, { icon: 'fa-wallet', color: '#27ae60' }, { icon: 'fa-credit-card', color: '#2980b9' },
        { icon: 'fa-money-bill-wave', color: '#27ae60' }, { icon: 'fa-piggy-bank', color: '#e91e63' }, { icon: 'fa-university', color: '#2c3e50' },
        { icon: 'fa-receipt', color: '#9e9e9e' }, { icon: 'fa-percentage', color: '#c0392b' }, { icon: 'fa-donate', color: '#2196f3' },

        // Travel (Various)
        { icon: 'fa-map-marked-alt', color: '#2ecc71' }, { icon: 'fa-luggage-cart', color: '#e67e22' }, { icon: 'fa-passport', color: '#2980b9' },
        { icon: 'fa-hotel', color: '#3498db' }, { icon: 'fa-route', color: '#27ae60' }, { icon: 'fa-landmark', color: '#795548' },

        // Nature & Science (Green/Purple)
        { icon: 'fa-tree', color: '#4caf50' }, { icon: 'fa-leaf', color: '#8bc34a' }, { icon: 'fa-seedling', color: '#4caf50' },
        { icon: 'fa-vial', color: '#9c27b0' }, { icon: 'fa-dna', color: '#e91e63' }, { icon: 'fa-atom', color: '#03a9f4' },
        { icon: 'fa-brain', color: '#ff80ab' }, { icon: 'fa-meteor', color: '#f39c12' }, { icon: 'fa-cloud', color: '#3498db' }
    ];

    const ICON_KEYWORDS = {
        'pizza': 'fa-pizza-slice', 'hamburger': 'fa-hamburger', 'panino': 'fa-hamburger', 'cibo': 'fa-utensils', 'ristorante': 'fa-utensils',
        'cena': 'fa-utensils', 'pranzo': 'fa-utensils', 'spesa': 'fa-shopping-cart', 'market': 'fa-shopping-cart', 'supermercato': 'fa-shopping-cart',
        'caffè': 'fa-coffee', 'colazione': 'fa-coffee', 'bar': 'fa-glass-cheers', 'birra': 'fa-beer', 'vino': 'fa-wine-glass', 'cocktail': 'fa-cocktail',
        'casa': 'fa-home', 'affitto': 'fa-home', 'luce': 'fa-lightbulb', 'bolletta': 'fa-file-invoice-dollar', 'gas': 'fa-gas-pump', 'acqua': 'fa-faucet',
        'internet': 'fa-wifi', 'fibra': 'fa-wifi', 'telefono': 'fa-mobile-alt', 'cellulare': 'fa-mobile-alt', 'rfiuti': 'fa-trash', 'spazzatura': 'fa-trash',
        'auto': 'fa-car', 'macchina': 'fa-car', 'benzina': 'fa-gas-pump', 'carburante': 'fa-gas-pump', 'metano': 'fa-gas-pump', 'parcheggio': 'fa-parking', 'mezzi': 'fa-bus',
        'treno': 'fa-train', 'bus': 'fa-bus', 'volo': 'fa-plane', 'viaggio': 'fa-map-marked-alt', 'viaggi': 'fa-map-marked-alt', 'hotel': 'fa-hotel', 'vacanza': 'fa-umbrella-beach',
        'salute': 'fa-heartbeat', 'medico': 'fa-user-md', 'dentista': 'fa-tooth', 'farmacia': 'fa-pills', 'medicine': 'fa-pills', 'sport': 'fa-dumbbell',
        'palestra': 'fa-dumbbell', 'calcio': 'fa-soccer-ball', 'piscina': 'fa-swimming-pool', 'cane': 'fa-dog', 'gatto': 'fa-cat', 'animale': 'fa-paw',
        'regalo': 'fa-gift', 'festa': 'fa-glass-cheers', 'cinema': 'fa-movie', 'film': 'fa-tv', 'netflix': 'fa-tv', 'musica': 'fa-music',
        'gioco': 'fa-gamepad', 'ps5': 'fa-gamepad', 'xbox': 'fa-gamepad', 'lavoro': 'fa-briefcase', 'stipendio': 'fa-money-bill-wave',
        'bonus': 'fa-piggy-bank', 'soldi': 'fa-coins', 'banca': 'fa-university', 'bancomat': 'fa-credit-card', 'carta': 'fa-credit-card',
        'vestiti': 'fa-tshirt', 'abbigliamento': 'fa-tshirt', 'scarpe': 'fa-shoe-prints', 'shopping': 'fa-shopping-bag', 'estetica': 'fa-spa', 'barbiere': 'fa-cut',
        'capelli': 'fa-cut', 'parrucchiere': 'fa-cut', 'scuola': 'fa-graduation-cap', 'università': 'fa-graduation-cap', 'libro': 'fa-book', 'cancelleria': 'fa-pencil-alt',
        'computer': 'fa-laptop', 'tech': 'fa-laptop', 'amazon': 'fa-shopping-bag', 'pulizie': 'fa-broom', 'riparazione': 'fa-wrench',
        'ferramenta': 'fa-hammer', 'giardino': 'fa-leaf', 'piante': 'fa-seedling', 'assicurazione': 'fa-shield-alt', 'tasse': 'fa-percentage'
    };
    let pickerState = { mode: null, targetId: null, groupId: null, icon: 'fa-tag' };
    const UI_PICKER = {
        open(mode, targetId, groupId) {
            pickerState = { mode, targetId, groupId, icon: 'fa-tag' };
            const titleEl = document.querySelector('#modal-icon-picker h2');
            const nameInput = document.getElementById('new-cat-name'); nameInput.value = '';
            if (mode === 'create-acc') { titleEl.textContent = 'Nuovo Conto'; pickerState.icon = 'fa-university'; }
            else if (mode === 'edit-acc') { titleEl.textContent = 'Modifica Conto'; const a = Store.data.accounts.find(x => x.id == targetId); if (a) { nameInput.value = a.name; pickerState.icon = a.icon; } }
            else if (mode === 'create-group') { titleEl.textContent = 'Nuova Cat. Principale'; pickerState.icon = 'fa-folder'; }
            else if (mode === 'edit-group') { titleEl.textContent = 'Modifica Cat. Principale'; const g = Store.data.groups.find(x => x.id == targetId); if (g) { nameInput.value = g.name; pickerState.icon = g.icon; } }
            else if (mode === 'create-cat') { titleEl.textContent = 'Nuova Sottocategoria'; pickerState.icon = 'fa-tag'; }
            else if (mode === 'edit-cat') { titleEl.textContent = 'Modifica Sottocategoria'; const c = Store.data.categories.find(x => x.id == targetId); if (c) { nameInput.value = c.name; pickerState.icon = c.icon; } }
            this.renderGrid(); document.getElementById('modal-icon-picker').classList.remove('hidden');
        },
        renderGrid() {
            const grid = document.getElementById('icons-grid');
            // Sort to put selected at top
            const sortedList = [...ICONS_LIST].sort((a, b) => (b.icon === pickerState.icon) - (a.icon === pickerState.icon));
            grid.innerHTML = sortedList.map(item => `
                <div class="icon-option ${item.icon === pickerState.icon ? 'selected' : ''}" 
                     onclick="window.setPickerIcon('${item.icon}')" 
                     style="color:${item.color}; border-color:${item.icon === pickerState.icon ? item.color : '#eee'}; background:${item.icon === pickerState.icon ? item.color + '10' : 'transparent'};">
                    <i class="fas ${item.icon}"></i>
                </div>
            `).join('');
        },
        handleNameInput(e) {
            const val = e.target.value.toLowerCase().trim();
            if (!val) return;
            for (const kw in ICON_KEYWORDS) {
                if (val.includes(kw)) {
                    const icon = ICON_KEYWORDS[kw];
                    if (pickerState.icon !== icon) {
                        pickerState.icon = icon;
                        this.renderGrid();
                    }
                    break;
                }
            }
        }
    };
    window.setPickerIcon = (icon) => { pickerState.icon = icon; UI_PICKER.renderGrid(); };

    // --- GLOBAL ACTIONS ---
    window.delTrx = (id) => { if (confirm('Eliminare?')) { Store.data.transactions = Store.data.transactions.filter(t => t.id != id); Store.recalculateBalances(); Store.save(); UI.updateAll(); } };
    window.delRec = (id) => { if (confirm('Eliminare ricorrenza?')) { Store.data.recurring = Store.data.recurring.filter(r => r.id != id); Store.save(); UI.updateAll(); } };
    window.editTrx = (id) => {
        const t = Store.data.transactions.find(x => x.id == id); if (!t) return;
        UI.editingId = id; document.getElementById('modal-title').textContent = 'Modifica Transazione';
        document.getElementById('amount').value = t.amount;
        document.getElementById('description').value = t.description;

        // Fix timezone issue: extract YYYY-MM-DD from ISO string
        const dateStr = t.date ? t.date.split('T')[0] : new Date().toISOString().split('T')[0];
        document.getElementById('date').value = dateStr;
        document.getElementById('account-id').value = t.accountId;

        // Update category search field
        const cat = Store.data.categories.find(c => c.id === t.category);
        if (cat) {
            document.getElementById('category-search').value = cat.name;
            document.getElementById('category').value = cat.id;
            const iconWrapper = document.getElementById('selected-cat-icon-wrapper');
            if (iconWrapper) {
                iconWrapper.innerHTML = `<i class="fas ${cat.icon}" style="color:${cat.color || '#666'};"></i>`;
            }
        }

        document.querySelector(`.type-tab[data-type="${t.type}"]`)?.click();
        document.getElementById('modal').classList.remove('hidden');
    };
    window.editRec = (id) => {
        const r = Store.data.recurring.find(x => x.id == id); if (!r) return;
        document.getElementById('rec-id').value = r.id;
        document.getElementById('rec-amount').value = r.amount;
        document.getElementById('rec-description').value = r.description;
        document.getElementById('rec-category').value = r.categoryId;
        document.getElementById('rec-account-id').value = r.accountId;

        // Fix timezone issue
        const dateStr = r.nextDueDate ? r.nextDueDate.split('T')[0] : new Date().toISOString().split('T')[0];
        document.getElementById('rec-date').value = dateStr;

        document.getElementById('rec-repeat').checked = !!r.repeat;
        document.getElementById('modal-rec-title').textContent = 'Modifica Ricorrenza';
        document.getElementById('modal-recurring').classList.remove('hidden');
    };
    window.removeCatBudget = (id) => {
        if (Store.data.budgetSettings?.categoryBudgets) {
            delete Store.data.budgetSettings.categoryBudgets[id];
            UI.renderBucketBudgetSettings();
        }
    };

    let tempBudget = { id: '', startDate: '', endDate: '', totalAmount: 0, categoryBudgets: {} };

    window.editBudgetDefinition = (id) => {
        const b = (Store.data.budgets || []).find(x => x.id === id);
        if (!b) return;
        tempBudget = JSON.parse(JSON.stringify(b));
        document.getElementById('budget-id').value = tempBudget.id;
        document.getElementById('budget-start-date').value = tempBudget.startDate;
        document.getElementById('budget-end-date').value = tempBudget.endDate;
        document.getElementById('budget-total-amount').value = tempBudget.totalAmount;
        document.getElementById('modal-budget-settings').classList.remove('hidden');
        UI.renderBucketBudgetSettings(tempBudget.categoryBudgets);
    };

    window.deleteBudgetDefinition = (id) => {
        if (confirm('Eliminare questa definizione di budget?')) {
            Store.data.budgets = (Store.data.budgets || []).filter(b => b.id !== id);
            Store.save(); UI.updateAll();
        }
    };

    window.removeCatBudgetLocal = (id) => {
        delete tempBudget.categoryBudgets[id];
        UI.renderBucketBudgetSettings(tempBudget.categoryBudgets);
    };
    window.UI_REFRESH = UI.updateAll;

    Store.init();

    // --- EVENT LISTENERS ---
    document.getElementById('new-cat-name')?.addEventListener('input', (e) => UI_PICKER.handleNameInput(e));

    // Category Search Functionality
    const categorySearchInput = document.getElementById('category-search');
    const categoryDropdown = document.getElementById('category-dropdown');
    const categoryHiddenInput = document.getElementById('category');
    const selectedCatIconWrapper = document.getElementById('selected-cat-icon-wrapper');

    function populateCategoryDropdown(searchTerm = '') {
        if (!categoryDropdown) return;

        const term = searchTerm.toLowerCase();
        let html = '';

        Store.data.groups.forEach(group => {
            const groupCats = Store.data.categories.filter(c => c.groupId === group.id);
            const filteredCats = groupCats.filter(c => c.name.toLowerCase().includes(term));

            if (filteredCats.length > 0) {
                html += `<div style="padding:8px 12px; background:#f5f5f5; font-weight:600; font-size:0.85rem; color:#666; border-bottom:1px solid #eee;">${group.name}</div>`;
                filteredCats.forEach(cat => {
                    html += `
                        <div class="category-option" data-id="${cat.id}" data-name="${cat.name}" data-icon="${cat.icon}" data-color="${cat.color || '#666'}" 
                             style="padding:10px 12px; cursor:pointer; display:flex; align-items:center; border-bottom:1px solid #f5f5f5; transition:background 0.2s;"
                             onmouseover="this.style.background='#f9f9f9'" onmouseout="this.style.background='white'">
                            <i class="fas ${cat.icon}" style="margin-right:10px; width:20px; color:${cat.color || '#666'}; text-align:center;"></i>
                            <span>${cat.name}</span>
                        </div>
                    `;
                });
            }
        });

        if (html === '') {
            html = '<div style="padding:15px; text-align:center; color:#999; font-size:0.9rem;">Nessuna categoria trovata</div>';
        }

        categoryDropdown.innerHTML = html;
        categoryDropdown.classList.remove('hidden');

        // Add click handlers to options
        document.querySelectorAll('.category-option').forEach(opt => {
            opt.addEventListener('click', () => {
                const id = opt.dataset.id;
                const name = opt.dataset.name;
                const icon = opt.dataset.icon;
                const color = opt.dataset.color;

                categoryHiddenInput.value = id;
                categorySearchInput.value = name;
                categoryDropdown.classList.add('hidden');

                // Update icon
                if (selectedCatIconWrapper) {
                    selectedCatIconWrapper.innerHTML = `<i class="fas ${icon}" style="color:${color};"></i>`;
                }
            });
        });
    }

    if (categorySearchInput) {
        categorySearchInput.addEventListener('focus', () => {
            populateCategoryDropdown(categorySearchInput.value);
        });

        categorySearchInput.addEventListener('input', (e) => {
            populateCategoryDropdown(e.target.value);
        });

        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#category-search-container')) {
                categoryDropdown?.classList.add('hidden');
            }
        });
    }

    // Auto-categorize transaction based on description
    document.getElementById('description')?.addEventListener('input', (e) => {
        const val = e.target.value.toLowerCase().trim();
        if (val.length < 3) return;

        let foundIcon = null;
        for (const kw in ICON_KEYWORDS) {
            if (val.includes(kw)) { foundIcon = ICON_KEYWORDS[kw]; break; }
        }

        if (foundIcon) {
            // Find a category that uses this icon
            const match = Store.data.categories.find(c => c.icon === foundIcon);
            if (match) {
                const catSelect = document.getElementById('category');
                if (catSelect && catSelect.value !== match.id) {
                    catSelect.value = match.id;
                    // Optional: Visual feedback like a brief highlight
                    catSelect.style.outline = '2px solid var(--primary-color)';
                    setTimeout(() => catSelect.style.outline = 'none', 1000);
                }
            }
        }
    });

    document.body.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tab]'); if (btn) window.switchTab(btn.dataset.tab);
        const actionBtn = e.target.closest('.action-btn');
        if (actionBtn) {
            const { action, id, groupId } = actionBtn.dataset;
            if (action === 'edit-account') UI_PICKER.open('edit-acc', id);
            else if (action === 'delete-account' && confirm('Eliminare conto?')) { Store.data.accounts = Store.data.accounts.filter(a => a.id != id); Store.save(); UI.updateAll(); }
            else if (action === 'add-category') UI_PICKER.open('create-cat', null, groupId);
            else if (action === 'edit-category') UI_PICKER.open('edit-cat', id);
            else if (action === 'delete-category' && confirm('Eliminare?')) { Store.data.categories = Store.data.categories.filter(c => c.id != id); Store.save(); UI.updateAll(); }
            else if (action === 'edit-group') UI_PICKER.open('edit-group', id);
            else if (action === 'delete-group' && confirm('Eliminare?')) { Store.data.groups = Store.data.groups.filter(g => g.id != id); Store.save(); UI.updateAll(); }
        }
        if (e.target.closest('#add-account-btn')) UI_PICKER.open('create-acc');
        if (e.target.closest('#add-group-btn')) UI_PICKER.open('create-group');
        if (e.target.closest('#add-recurring-btn')) {
            document.getElementById('recurring-form').reset();
            document.getElementById('rec-id').value = '';

            // Fix timezone issue
            const today = new Date().toISOString().split('T')[0];
            document.getElementById('rec-date').value = today;

            document.getElementById('rec-repeat').checked = true;
            document.getElementById('modal-recurring').classList.remove('hidden');
        }
    });

    document.getElementById('confirm-add-cat')?.addEventListener('click', () => {
        const name = document.getElementById('new-cat-name').value; if (!name) return alert('Inserisci un nome');
        const { mode, targetId, groupId, icon } = pickerState;
        const iconData = ICONS_LIST.find(i => i.icon === icon);
        const color = iconData ? iconData.color : '#666';

        if (mode === 'create-acc') Store.data.accounts.push({ id: 'acc_' + Date.now(), name, balance: 0, icon, color });
        else if (mode === 'edit-acc') { const a = Store.data.accounts.find(x => x.id == targetId); if (a) { a.name = name; a.icon = icon; a.color = color; } }
        else if (mode === 'create-group') Store.data.groups.push({ id: 'grp_' + Date.now(), name, icon, color });
        else if (mode === 'edit-group') { const g = Store.data.groups.find(x => x.id == targetId); if (g) { g.name = name; g.icon = icon; g.color = color; } }
        else if (mode === 'create-cat') Store.data.categories.push({ id: 'cat_' + Date.now(), groupId, name, icon, color });
        else if (mode === 'edit-cat') { const c = Store.data.categories.find(x => x.id == targetId); if (c) { c.name = name; c.icon = icon; c.color = color; } }
        Store.save(); UI.updateAll(); document.getElementById('modal-icon-picker').classList.add('hidden');
    });

    document.getElementById('close-icon-picker')?.addEventListener('click', () => document.getElementById('modal-icon-picker').classList.add('hidden'));
    document.getElementById('close-modal-rec')?.addEventListener('click', () => document.getElementById('modal-recurring').classList.add('hidden'));
    document.getElementById('close-budget-settings')?.addEventListener('click', () => document.getElementById('modal-budget-settings').classList.add('hidden'));

    document.getElementById('add-cat-budget-btn')?.addEventListener('click', () => {
        const catId = document.getElementById('budget-cat-select').value;
        const amount = parseFloat(document.getElementById('budget-cat-amount').value) || 0;
        if (!catId || amount <= 0) return alert('Seleziona categoria e importo valido');
        tempBudget.categoryBudgets[catId] = amount;
        UI.renderBucketBudgetSettings(tempBudget.categoryBudgets);
        document.getElementById('budget-cat-amount').value = '';
    });

    document.getElementById('save-budget-settings')?.addEventListener('click', () => {
        const id = document.getElementById('budget-id').value;
        const startDate = document.getElementById('budget-start-date').value;
        const endDate = document.getElementById('budget-end-date').value;
        const totalAmount = parseFloat(document.getElementById('budget-total-amount').value) || 0;

        if (!startDate || !endDate) return alert('Seleziona entrambe le date');

        const catSum = Object.values(tempBudget.categoryBudgets).reduce((s, a) => s + (parseFloat(a) || 0), 0);
        if (totalAmount < catSum) {
            if (!confirm(`Il budget totale (${totalAmount}€) è inferiore alla somma dei budget categoria (${catSum}€). Procedere?`)) return;
        }

        const data = {
            id: id || 'b_' + Date.now(),
            startDate, endDate, totalAmount,
            categoryBudgets: tempBudget.categoryBudgets
        };

        if (!Store.data.budgets) Store.data.budgets = [];
        if (id) {
            const idx = Store.data.budgets.findIndex(b => b.id === id);
            if (idx !== -1) Store.data.budgets[idx] = data;
        } else {
            Store.data.budgets.push(data);
        }

        Store.save(); UI.updateAll();
        document.getElementById('modal-budget-settings').classList.add('hidden');
    });

    document.getElementById('recurring-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('rec-id').value;

        // Fix timezone issue
        const recDateValue = document.getElementById('rec-date').value;
        const recDateISO = recDateValue ? new Date(recDateValue + 'T12:00:00').toISOString() : new Date().toISOString();

        const data = {
            amount: parseFloat(document.getElementById('rec-amount').value) || 0,
            description: document.getElementById('rec-description').value,
            categoryId: document.getElementById('rec-category').value,
            accountId: document.getElementById('rec-account-id').value,
            nextDueDate: recDateISO,
            repeat: document.getElementById('rec-repeat').checked
        };

        if (id) {
            const idx = Store.data.recurring.findIndex(r => r.id === id);
            if (idx !== -1) Store.data.recurring[idx] = { ...Store.data.recurring[idx], ...data };
        } else {
            Store.data.recurring.push({ id: 'rec_' + Date.now(), ...data });
        }

        Store.save();
        UI.updateAll();
        document.getElementById('modal-recurring').classList.add('hidden');
    });

    document.getElementById('add-btn')?.addEventListener('click', () => {
        UI.editingId = null;
        document.getElementById('transaction-form').reset();

        // Fix timezone issue: set today's date as YYYY-MM-DD string
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('date').value = today;

        // Reset category search
        document.getElementById('category-search').value = '';
        document.getElementById('category').value = '';
        const iconWrapper = document.getElementById('selected-cat-icon-wrapper');
        if (iconWrapper) {
            iconWrapper.innerHTML = '<i class="fas fa-question-circle"></i>';
        }

        document.getElementById('modal-title').textContent = 'Aggiungi';
        document.getElementById('modal').classList.remove('hidden');
    });
    document.getElementById('close-modal-btn')?.addEventListener('click', () => document.getElementById('modal').classList.add('hidden'));

    document.getElementById('transaction-form')?.addEventListener('submit', (e) => {
        e.preventDefault();

        const amt = parseFloat(document.getElementById('amount').value) || 0;
        const type = document.getElementById('selected-type').value;
        const categoryValue = document.getElementById('category').value;

        // Debug logging
        console.log('Form submit - Editing ID:', UI.editingId);
        console.log('Form data:', {
            amount: amt,
            type: type,
            category: categoryValue,
            description: document.getElementById('description').value,
            date: document.getElementById('date').value
        });

        // Fix timezone issue: use the date string directly instead of valueAsDate
        const dateInput = document.getElementById('date');
        const dateValue = dateInput.value; // Format: YYYY-MM-DD
        const dateISO = dateValue ? new Date(dateValue + 'T12:00:00').toISOString() : new Date().toISOString();

        const data = {
            type,
            amount: amt,
            description: document.getElementById('description').value,
            date: dateISO,
            accountId: document.getElementById('account-id').value,
            category: categoryValue
        };

        if (type === 'transfer') data.toAccountId = document.getElementById('to-account-id').value;

        if (UI.editingId) {
            const idx = Store.data.transactions.findIndex(t => t.id == UI.editingId);
            console.log('Updating transaction at index:', idx);
            if (idx !== -1) {
                Store.data.transactions[idx] = { ...Store.data.transactions[idx], ...data };
                console.log('Updated transaction:', Store.data.transactions[idx]);
            }
        } else {
            Store.data.transactions.unshift({ id: 't_' + Date.now(), ...data });
            console.log('Created new transaction');
        }

        Store.recalculateBalances();
        Store.save();
        console.log('Data saved to localStorage');
        UI.updateAll();
        document.getElementById('modal').classList.add('hidden');
    });

    document.querySelectorAll('.type-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.type-tab').forEach(t => t.classList.remove('active')); tab.classList.add('active');
            const type = tab.dataset.type; document.getElementById('selected-type').value = type;
            document.getElementById('category-row').classList.toggle('hidden', type === 'transfer');
            document.getElementById('to-account-row').classList.toggle('hidden', type !== 'transfer');
        });
    });

    // Populate Settings Modal on Open
    document.querySelector('[onclick*="modal-budget-settings"]')?.addEventListener('click', () => {
        tempBudget = { id: '', startDate: '', endDate: '', totalAmount: 0, categoryBudgets: {} };
        document.getElementById('budget-id').value = '';
        document.getElementById('budget-start-date').value = '';
        document.getElementById('budget-end-date').value = '';
        document.getElementById('budget-total-amount').value = 0;
        UI.renderBucketBudgetSettings({});
        UI.renderMultiBudgetSettings();
    });
});
