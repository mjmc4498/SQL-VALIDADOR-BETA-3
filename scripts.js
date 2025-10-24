document.addEventListener('DOMContentLoaded', () => {
    const sqlForm = document.getElementById('sql-form');
    const sqlCode = document.getElementById('sql-code');
    const copySqlButton = document.getElementById('copy-sql');
    const downloadSqlButton = document.getElementById('download-sql');

    loadFormData();

    sqlForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = getFormData();
        const generatedSql = generateSql(formData);
        sqlCode.textContent = generatedSql;
        saveFormData(formData);
    });

    copySqlButton.addEventListener('click', () => {
        const code = sqlCode.textContent;
        if (code && code !== '...your generated SQL will appear here...') {
            navigator.clipboard.writeText(code).then(() => {
                alert('SQL copied to clipboard!');
            }, (err) => {
                alert('Failed to copy SQL: ', err);
            });
        }
    });

    downloadSqlButton.addEventListener('click', () => {
        const code = sqlCode.textContent;
        if (code && code !== '...your generated SQL will appear here...') {
            const blob = new Blob([code], { type: 'text/plain' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'validation.sql';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    });

    // --- Refactored SQL Generation Logic ---

    const sqlDialects = {
        postgresql: {
            quote: (identifier) => `"${identifier}"`,
            table: (dataset, table) => `${dataset}.${table}`,
        },
        mysql: {
            quote: (identifier) => `\`${identifier}\``,
            table: (dataset, table) => `${dataset}.${table}`,
        },
        sqlserver: {
            quote: (identifier) => `[${identifier}]`,
            table: (dataset, table) => `${dataset}.${table}`,
        },
        bigquery: {
            quote: (identifier) => `\`${identifier}\``,
            table: (dataset, table) => `\`${dataset}.${table}\``,
        },
        azuresql: {
            quote: (identifier) => `[${identifier}]`,
            table: (dataset, table) => `${dataset}.${table}`,
        },
        mongodb: {
            // MongoDB is a special case and will be handled separately
        }
    };

    function getFormData() {
        return {
            project: document.getElementById('project').value,
            dataset: document.getElementById('dataset').value,
            tables: document.getElementById('tables').value.split(',').map(t => t.trim()).filter(t => t),
            fields: document.getElementById('fields').value.split(',').map(f => f.trim()).filter(f => f),
            filters: document.getElementById('filters').value,
            sqlEngine: document.getElementById('sql-engine').value,
        };
    }

    function generateSql(data) {
        const { project, dataset, tables, sqlEngine } = data;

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
        sql += '-- Counts the total number of records in each table.\n';

        tables.forEach(table => {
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
        if (fields.length === 0) return '';

        let sql = '-- Nullity Validation\n';
        sql += '-- Checks for NULL values in specified fields.\n';

        tables.forEach(table => {
            const nullChecks = fields.map(field => `${dialect.quote(field)} IS NULL`).join(' OR ');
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
        if (tables.length < 2 || fields.length < 1) return '';

        let sql = '-- Referential Integrity Validation\n';
        sql += '-- Checks for orphaned records between two tables.\n';

        const parentTable = tables[0];
        const childTable = tables[1];
        const joinField = fields[0];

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

        tables.forEach(table => {
            // Nullity check
            const nullChecks = fields.map(field => `{"${field}": null}`);
            mongoQuery += `// Nullity check on collection: ${table}\n`;
            mongoQuery += `db.getCollection('${table}').countDocuments({ $or: [${nullChecks.join(', ')}] });\n\n`;
        });

        return mongoQuery;
    }

    function saveFormData(formData) {
        // We need to convert the arrays back to strings for the input fields
        const storableFormData = { ...formData, tables: formData.tables.join(', '), fields: formData.fields.join(', ') };
        localStorage.setItem('sqlFormData', JSON.stringify(storableFormData));
    }

    function loadFormData() {
        const savedData = localStorage.getItem('sqlFormData');
        if (savedData) {
            const formData = JSON.parse(savedData);
            document.getElementById('project').value = formData.project || '';
            document.getElementById('dataset').value = formData.dataset || '';
            document.getElementById('tables').value = formData.tables || '';
            document.getElementById('fields').value = formData.fields || '';
            document.getElementById('filters').value = formData.filters || '';
            document.getElementById('sql-engine').value = formData.sqlEngine || 'postgresql';
        }
    }
});
