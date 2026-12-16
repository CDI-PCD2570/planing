// ชั้นข้อมูล: การอ่าน/เขียน Supabase ทั้งหมดอยู่ในไฟล์นี้
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

function mapProjectToRow(p) {
    return {
        id: p.id,
        title: p.title,
        activity: p.activity || '',
        department: p.department,
        updated_at: p.updatedAt,
        progress_stage: p.progressStage,
        status: p.status,
        execution_type: p.executionType || '',
        closing_type: p.closingType || '',
        details: p.details || '',
        history: Array.isArray(p.history) ? p.history : []
    };
}

function mapRowToProject(row) {
    return {
        id: row.id,
        title: row.title,
        activity: row.activity || '',
        department: row.department,
        updatedAt: row.updated_at,
        progressStage: row.progress_stage,
        status: row.status,
        executionType: row.execution_type || '',
        closingType: row.closing_type || '',
        details: row.details || '',
        history: Array.isArray(row.history) ? row.history : []
    };
}

function mapCatalogItemToRow(item, sortOrder) {
    return {
        project: item.project,
        activities: item.activities,
        locked_department: item.lockedDepartment || null,
        sort_order: sortOrder,
        updated_at: new Date().toISOString()
    };
}

function mapRowToCatalogItem(r) {
    return {
        project: r.project,
        activities: Array.isArray(r.activities) && r.activities.length > 0 ? r.activities : ['ดำเนินโครงการ/กิจกรรมหลัก'],
        lockedDepartment: r.locked_department || null,
        sortOrder: r.sort_order ?? 0
    };
}

// คืน data หรือโยน error เพื่อให้ผู้เรียกจัดการที่เดียว
async function run(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

// Supabase คืนข้อมูลครั้งละไม่เกิน 1,000 แถว จึงอ่านทีละหน้า
async function fetchAll(table, orderColumn) {
    const size = 1000;
    const rows = [];
    for (let from = 0; ; from += size) {
        const page = await run(db.from(table).select('*').order(orderColumn).range(from, from + size - 1));
        rows.push(...page);
        if (page.length < size) return rows;
    }
}

const api = {
    async listProjects() {
        return (await fetchAll('projects', 'id')).map(mapRowToProject);
    },
    async listCatalog() {
        return (await fetchAll('project_catalog', 'sort_order')).map(mapRowToCatalogItem);
    },
    async insertProject(project) {
        return mapRowToProject(await run(db.from('projects').insert(mapProjectToRow(project)).select().single()));
    },
    async updateProject(project) {
        const row = mapProjectToRow(project);
        return mapRowToProject(await run(db.from('projects').update(row).eq('id', row.id).select().single()));
    },
    async deleteProject(id) {
        // .single() ทำให้แจ้ง error หากไม่มีแถวถูกลบ (เช่น ติดสิทธิ์ RLS)
        await run(db.from('projects').delete().eq('id', id).select().single());
    },
    async insertCatalogItem(item, sortOrder) {
        await run(db.from('project_catalog').insert(mapCatalogItemToRow(item, sortOrder)));
    },
    async updateActivities(projectName, activities) {
        await run(db.from('project_catalog')
            .update({ activities, updated_at: new Date().toISOString() })
            .eq('project', projectName).select().single());
    },
    async upsertCatalog(items) {
        await run(db.from('project_catalog').upsert(items.map(mapCatalogItemToRow), { onConflict: 'project' }));
    },
    onChange(callback) {
        db.channel('cdi-pcd')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, callback)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'project_catalog' }, callback)
            .subscribe();
    }
};
