export const UI = {
    elements: {
        totalBalance: document.getElementById('total-balance'),
        totalIncome: document.getElementById('total-income'),
        totalExpense: document.getElementById('total-expense'),
        transactionList: document.getElementById('transaction-list'),
        modal: document.getElementById('modal'),
        form: document.getElementById('transaction-form'),
    },

    formatCurrency(amount) {
        return new Intl.NumberFormat('it-IT', {
            style: 'currency',
            currency: 'EUR'
        }).format(amount);
    },

    formatDate(dateString) {
        const options = { year: 'numeric', month: 'short', day: 'numeric' };
        return new Date(dateString).toLocaleDateString('it-IT', options);
    },

    getIconByCategory(category) {
        const icons = {
            casa: 'fa-home',
            cibo: 'fa-utensils',
            trasporti: 'fa-car',
            svago: 'fa-gamepad',
            salute: 'fa-medkit',
            stipendio: 'fa-money-bill-wave',
            regalo: 'fa-gift',
            altro: 'fa-tag'
        };
        return icons[category] || 'fa-tag';
    },

    renderTotals(totals) {
        this.elements.totalBalance.textContent = this.formatCurrency(totals.balance);
        this.elements.totalIncome.textContent = `+ ${this.formatCurrency(totals.income)}`;
        this.elements.totalExpense.textContent = `- ${this.formatCurrency(totals.expense)}`;
    },

    renderTransactions(transactions) {
        this.elements.transactionList.innerHTML = '';

        if (transactions.length === 0) {
            this.elements.transactionList.innerHTML = '<li class="empty-state">Nessuna transazione registrata.<br>Aggiungine una ora!</li>';
            return;
        }

        transactions.forEach(t => {
            const li = document.createElement('li');
            li.className = 'transaction-item';

            const icon = this.getIconByCategory(t.category);
            const sign = t.type === 'income' ? '+' : '-';
            const amountClass = t.type;
            const formattedAmount = this.formatCurrency(t.amount);

            li.innerHTML = `
                <div class="t-info">
                    <div class="t-icon">
                        <i class="fas ${icon}"></i>
                    </div>
                    <div class="t-details">
                        <h5>${t.description}</h5>
                        <span>${this.formatDate(t.date)} • ${t.category}</span>
                    </div>
                </div>
                <div class="t-amount ${amountClass}">
                    ${sign} ${formattedAmount}
                </div>
            `;

            // Add verify/delete option on long press or similar could be added here
            // For now simple delete button
            const deleteBtn = document.createElement('button');
            deleteBtn.innerHTML = '<i class="fas fa-trash"></i>';
            deleteBtn.className = 'btn-text';
            deleteBtn.style.color = 'var(--text-secondary)';
            deleteBtn.style.marginLeft = '10px';
            deleteBtn.onclick = () => {
                if (confirm('Eliminare transazione?')) {
                    document.dispatchEvent(new CustomEvent('delete-transaction', { detail: t.id }));
                }
            };
            li.appendChild(deleteBtn);

            this.elements.transactionList.appendChild(li);
        });
    },

    showModal() {
        this.elements.modal.classList.add('active');
        // Reset form for new entry or keep it? Reset is better
        this.elements.form.reset();
        document.getElementById('type-expense').checked = true; // Default
    },

    hideModal() {
        this.elements.modal.classList.remove('active');
    }
};
