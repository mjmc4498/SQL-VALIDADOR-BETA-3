document.addEventListener('DOMContentLoaded', () => {
    const sqlForm = document.getElementById('sql-form');
    const copySqlButton = document.getElementById('copy-sql');
    const downloadSqlButton = document.getElementById('download-sql');
    const themeSwitch = document.getElementById('theme-switch');
    const sqlModal = new bootstrap.Modal(document.getElementById('sql-modal'));
    const historySelect = document.getElementById('history-select');
    const loadHistoryButton = document.getElementById('load-history');
    const clearHistoryButton = document.getElementById('clear-history');

    // --- Initialize Tooltips ---
    const tooltipTriggerList = document.querySelectorAll('[data-bs-toggle="tooltip"]');
    const tooltipList = [...tooltipTriggerList].map(tooltipTriggerEl => new bootstrap.Tooltip(tooltipTriggerEl));

    // --- Autocomplete Data ---
    const schemaData = {
        'invoices': ['invoice_id', 'customer_id', 'invoice_date', 'total_amount'],
        'payments': ['payment_id', 'invoice_id', 'payment_date', 'amount'],
        'customers': ['customer_id', 'first_name', 'last_name', 'email'],
        'products': ['product_id', 'product_name', 'price']
    };

    Autocomplete.init('#tables', {
        items: Object.keys(schemaData),
        multiple: true,
        separator: ','
    });

    Autocomplete.init('#fields', {
        items: [...new Set(Object.values(schemaData).flat())], // Unique fields
        multiple: true,
        separator: ','
    });

    const editor = CodeMirror.fromTextArea(document.getElementById('sql-code-editor'), {
        mode: 'text/x-sql',
        lineNumbers: true,
        theme: 'default',
        readOnly: true
    });


    // --- Theme Switch Logic ---
    const THEME_KEY = 'sqlGeneratorTheme';

    const setTheme = (isDark) => {
        document.documentElement.setAttribute('data-bs-theme', isDark ? 'dark' : 'light');
        editor.setOption('theme', isDark ? 'dracula' : 'default');
        themeSwitch.checked = isDark;
        localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    };

    themeSwitch.addEventListener('change', () => {
        setTheme(themeSwitch.checked);
    });

    const savedTheme = localStorage.getItem(THEME_KEY);
    setTheme(savedTheme === 'dark');

    // --- History Logic ---
    const HISTORY_KEY = 'sqlValidationHistory';
    let validationHistory = [];

    const loadHistory = () => {
        const savedHistory = localStorage.getItem(HISTORY_KEY);
        validationHistory = savedHistory ? JSON.parse(savedHistory) : [];
        populateHistorySelect();
    };

    const populateHistorySelect = () => {
        historySelect.innerHTML = '<option selected>-- Select a past validation --</option>';
        validationHistory.forEach((item, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = `${item.project} - ${new Date(item.timestamp).toLocaleString()}`;
            historySelect.appendChild(option);
        });
    };

    const saveToHistory = (formData) => {
        const newEntry = { ...formData, timestamp: new Date().toISOString() };
        validationHistory.unshift(newEntry);
        if (validationHistory.length > 20) {
            validationHistory.pop();
        }
        localStorage.setItem(HISTORY_KEY, JSON.stringify(validationHistory));
        populateHistorySelect();
    };

    loadHistoryButton.addEventListener('click', () => {
        const selectedIndex = historySelect.value;
        if (selectedIndex !== '-- Select a past validation --') {
            const selectedData = validationHistory[selectedIndex];
            setFormData(selectedData);
        }
    });

    clearHistoryButton.addEventListener('click', () => {
        if (confirm('Are you sure you want to clear the validation history?')) {
            validationHistory = [];
            localStorage.removeItem(HISTORY_KEY);
            populateHistorySelect();
        }
    });

    sqlForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = getFormData();
        const generatedSql = generateSql(formData);
        const formattedSql = sqlFormatter.format(generatedSql);
        editor.setValue(formattedSql);
        saveToHistory(formData);
        sqlModal.show();
    });

    copySqlButton.addEventListener('click', () => {
        const code = editor.getValue();
        if (code && code !== '-- your generated SQL will appear here...') {
            navigator.clipboard.writeText(code).then(() => {
                alert('SQL copied to clipboard!');
            }, (err) => {
                alert('Failed to copy SQL: ', err);
            });
        }
    });

    downloadSqlButton.addEventListener('click', () => {
        const code = editor.getValue();
        if (code && code !== '-- your generated SQL will appear here...') {
            const blob = new Blob([code], { type: 'text/plain' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'validation.sql';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    });

    // --- SQL Generation Logic ---
    const sqlDialects = {
        postgresql: { quote: (id) => `"${id}"`, table: (d, t) => `${d}.${t}` },
        mysql: { quote: (id) => `\`${id}\``, table: (d, t) => `${d}.${t}` },
        sqlserver: { quote: (id) => `[${id}]`, table: (d, t) => `${d}.${t}` },
        bigquery: { quote: (id) => `\`${id}\``, table: (d, t) => `\`${d}.${t}\`` },
        azuresql: { quote: (id) => `[${id}]`, table: (d, t) => `${d}.${t}` },
        mongodb: {}
    };

    function getFormData() {
        return {
            project: document.getElementById('project').value,
            dataset: document.getElementById('dataset').value,
            tables: document.getElementById('tables').value,
            fields: document.getElementById('fields').value,
            filters: document.getElementById('filters').value,
            sqlEngine: document.getElementById('sql-engine').value,
        };
    }

    function setFormData(data) {
        document.getElementById('project').value = data.project || '';
        document.getElementById('dataset').value = data.dataset || '';
        document.getElementById('tables').value = data.tables || '';
        document.getElementById('fields').value = data.fields || '';
        document.getElementById('filters').value = data.filters || '';
        document.getElementById('sql-engine').value = data.sqlEngine || 'postgresql';
    }

    function generateSql(data) {
        const { project, dataset, sqlEngine } = data;
        const tables = data.tables.split(',').map(t => t.trim()).filter(t => t);

        if (sqlEngine === 'mongodb') {
            return generateMongoDbQueries(data);
        }

        const dialect = sqlDialects[sqlEngine] || sqlDialects.postgresql;

        if (tables.length === 0) {
            return '-- Please enter at least one table name.';
        }

        let sql = `-- Project: ${project}\n`;
        sql += `-- Dataset: ${dataset}\n\n`;

        sql += generateNullityValidation(data, dialect);
        sql += generateReferentialIntegrity(data, dialect);
        sql += generateTotalityValidation(data, dialect);

        return sql;
    }

    function generateTotalityValidation({ dataset, tables, filters }, dialect) {
        let sql = '-- Totality Validation\n';
        const tableList = tables.split(',').map(t => t.trim()).filter(t => t);
        tableList.forEach(table => {
            let query = `SELECT COUNT(*) AS total_records\nFROM ${dialect.table(dataset, table)}`;
            if (filters) {
                query += `\nWHERE ${filters}`;
            }
            query += ';\n\n';
            sql += query;
        });
        return sql;
    }

    function generateNullityValidation({ dataset, tables, fields, filters }, dialect) {
        const fieldList = fields.split(',').map(f => f.trim()).filter(f => f);
        if (fieldList.length === 0) return '';

        let sql = '-- Nullity Validation\n';
        const tableList = tables.split(',').map(t => t.trim()).filter(t => t);
        tableList.forEach(table => {
            const nullChecks = fieldList.map(field => `${dialect.quote(field)} IS NULL`).join(' OR ');
            let query = `SELECT COUNT(*) AS null_records\nFROM ${dialect.table(dataset, table)}\nWHERE ${nullChecks}`;
            if (filters) {
                query += `\n  AND ${filters}`;
            }
            query += ';\n\n';
            sql += query;
        });
        return sql;
    }

    function generateReferentialIntegrity({ dataset, tables, fields, filters }, dialect) {
        const tableList = tables.split(',').map(t => t.trim()).filter(t => t);
        const fieldList = fields.split(',').map(f => f.trim()).filter(f => f);
        if (tableList.length < 2 || fieldList.length < 1) return '';

        let sql = '-- Referential Integrity Validation\n';
        const parentTable = tableList[0];
        const childTable = tableList[1];
        const joinField = fieldList[0];

        let query = `SELECT a.${dialect.quote(joinField)}\n`;
        query += `FROM ${dialect.table(dataset, parentTable)} a\n`;
        query += `LEFT JOIN ${dialect.table(dataset, childTable)} b ON a.${dialect.quote(joinField)} = b.${dialect.quote(joinField)}\n`;
        query += `WHERE b.${dialect.quote(joinField)} IS NULL`;

        if (filters) {
            query += `\n  AND ${filters}`;
        }
        query += ';\n\n';
        sql += query;
        return sql;
    }

    function generateMongoDbQueries(data) {
        const { dataset, tables, fields } = data;
        let mongoQuery = `// MongoDB Validations for database: ${dataset}\n\n`;
        const tableList = tables.split(',').map(t => t.trim()).filter(t => t);
        const fieldList = fields.split(',').map(f => f.trim()).filter(f => f);

        tableList.forEach(table => {
            const nullChecks = fieldList.map(field => `{"${field}": null}`);
            mongoQuery += `// Nullity check on collection: ${table}\n`;
            mongoQuery += `db.getCollection('${table}').countDocuments({ $or: [${nullChecks.join(', ')}] });\n\n`;
        });

        return mongoQuery;
    }

    // Initialize history on page load
    loadHistory();
});
