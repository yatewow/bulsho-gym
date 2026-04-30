// app.js

const firebaseConfig = {
  apiKey: "AIzaSyAS-Cqxm6H1vCM3YrpqrPuvxogmHUNQgS4",
  authDomain: "bulsho-gym.firebaseapp.com",
  projectId: "bulsho-gym",
  storageBucket: "bulsho-gym.firebasestorage.app",
  messagingSenderId: "503925590600",
  appId: "1:503925590600:web:7ec84d4a8e5018193a267d",
  measurementId: "G-91MB7C5DZV"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = firebase.auth();

let members = [];
let invoices = [];
let staff = [];
let products = [];
let systemUsers = [];
let cart = [];
let currentUserData = null;

// --- Auth & Role Logic ---
auth.onAuthStateChanged(user => {
    if (user) {
        db.collection("users").where("email", "==", user.email).limit(1).onSnapshot(querySnapshot => {
            if (!querySnapshot.empty) {
                const doc = querySnapshot.docs[0];
                currentUserData = { id: doc.id, ...doc.data() };
                setupUI(user, currentUserData);
                listenToDatabase();
            } else {
                auth.signOut();
                alert("Xogtaada lama helin! Fadlan la xiriir Admin-ka.");
            }
        });
    } else {
        document.getElementById('login-page').classList.remove('hidden');
        document.getElementById('app-layout').classList.add('hidden');
        
        // Reset login button if it was stuck
        const btn = document.getElementById('login-btn');
        if (btn) {
            btn.disabled = false;
            btn.innerText = "Gali System-ka";
        }
    }
});

function setupUI(user, data) {
    document.getElementById('login-page').classList.add('hidden');
    document.getElementById('app-layout').classList.remove('hidden');
    
    document.getElementById('user-name').innerText = data.name || user.email.split('@')[0];
    document.getElementById('user-role-label').innerText = data.role || 'User';
    document.getElementById('user-avatar').src = `https://ui-avatars.com/api/?name=${(data.name || 'U').replace(' ', '+')}&background=22c55e&color=fff`;

    // Role-based menu visibility
    const isAdmin = data.role === 'Admin';
    
    // Hide Admin-only menu items
    const adminMenus = ['menu-users', 'menu-reports'];
    adminMenus.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (isAdmin) el.classList.remove('hidden');
            else el.classList.add('hidden');
        }
    });

    if (!isAdmin && (window.currentPage === 'users' || window.currentPage === 'reports')) {
        showPage('dashboard');
    }
}

window.logout = function() {
    if(confirm("Ma hubtaa inaad ka baxayso?")) auth.signOut();
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-password').value;
    const btn = document.getElementById('login-btn');
    const errorMsg = document.getElementById('login-error');

    btn.disabled = true;
    btn.innerText = "Waa la galayaa...";
    errorMsg.classList.add('hidden');

    try {
        await auth.signInWithEmailAndPassword(email, pass);
    } catch (error) {
        errorMsg.classList.remove('hidden');
        btn.disabled = false;
        btn.innerText = "Gali System-ka";
        console.error(error);
    }
});

function toggleTheme() {
    const htmlClasses = document.documentElement.classList;
    const themeIcon = document.getElementById('theme-icon');
    const themeText = document.getElementById('theme-text');
    if (htmlClasses.contains('dark')) {
        htmlClasses.remove('dark'); localStorage.theme = 'light';
        themeIcon.className = 'fa-solid fa-moon mr-2'; themeText.innerText = 'Dark Mode';
    } else {
        htmlClasses.add('dark'); localStorage.theme = 'dark';
        themeIcon.className = 'fa-solid fa-sun mr-2'; themeText.innerText = 'Light Mode';
    }
}

if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
    document.getElementById('theme-icon').className = 'fa-solid fa-sun mr-2';
    document.getElementById('theme-text').innerText = 'Light Mode';
}

window.showPage = function(pageId) {
    window.currentPage = pageId;
    document.querySelectorAll('.page-section').forEach(el => el.classList.remove('active'));
    document.getElementById('page-' + pageId).classList.add('active');
    document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));
    const links = document.querySelectorAll('.nav-link');
    for(let link of links) {
        if(link.getAttribute('onclick').includes(pageId)) { link.classList.add('active'); break; }
    }
    
    // Close sidebar on mobile after clicking
    if (window.innerWidth < 1024) {
        toggleSidebar(false);
    }

    if(pageId === 'members') renderMembers();
    if(pageId === 'billing') renderInvoices();
    if(pageId === 'reports') renderReports();
    if(pageId === 'staff') renderStaff();
    if(pageId === 'inventory') renderProducts();
    if(pageId === 'users') renderUsers();
}

window.openModal = function(id) {
    if (id === 'invoice-modal') {
        const select = document.getElementById('i-member');
        select.innerHTML = '';
        members.forEach(m => {
            select.innerHTML += `<option value="${m.name}">${m.name} (${m.phone})</option>`;
        });
    }

    const modal = document.getElementById(id);
    modal.classList.remove('hidden');
    setTimeout(() => {
        modal.children[0].classList.add('scale-100', 'opacity-100');
        modal.children[0].classList.remove('scale-95', 'opacity-0');
    }, 10);
}

window.closeModal = function(id) { document.getElementById(id).classList.add('hidden'); }

// --- Auto-Expire Logic ---
async function checkExpirations(membersList) {
    const today = new Date();
    membersList.forEach(m => {
        if (m.status === 'Active' && m.joinDate) {
            const joinDate = new Date(m.joinDate);
            const daysDiff = (today - joinDate) / (1000 * 60 * 60 * 24);
            const limit = m.duration ? Number(m.duration) : 30;
            
            if (daysDiff >= limit) {
                db.collection("members").doc(m.id).update({ status: 'Expired' }).catch(e => console.error(e));
            }
        }
    });
}

let isListening = false;
function listenToDatabase() {
    if(isListening) return;
    isListening = true;
    
    db.collection("members").orderBy("createdAt", "desc").onSnapshot(snap => {
        members = []; snap.forEach(doc => members.push({ id: doc.id, ...doc.data() }));
        checkExpirations(members);
        if(document.getElementById('page-members').classList.contains('active')) renderMembers();
        updateDashboardStats();
        renderExpiring();
        renderRecentActivity();
    });
    db.collection("invoices").orderBy("createdAt", "desc").onSnapshot(snap => {
        invoices = []; snap.forEach(doc => invoices.push({ id: doc.id, ...doc.data() }));
        if(document.getElementById('page-billing').classList.contains('active')) renderInvoices();
        if(document.getElementById('page-reports').classList.contains('active')) renderReports();
        updateDashboardStats();
        renderRecentActivity();
    });
    db.collection("staff").orderBy("createdAt", "desc").onSnapshot(snap => {
        staff = []; snap.forEach(doc => staff.push({ id: doc.id, ...doc.data() }));
        if(document.getElementById('page-staff').classList.contains('active')) renderStaff();
    });
    db.collection("products").orderBy("createdAt", "desc").onSnapshot(snap => {
        products = []; snap.forEach(doc => products.push({ id: doc.id, ...doc.data() }));
        if(document.getElementById('page-inventory').classList.contains('active')) renderProducts();
    });
    db.collection("users").onSnapshot(snap => {
        systemUsers = []; snap.forEach(doc => systemUsers.push({ id: doc.id, ...doc.data() }));
        if(document.getElementById('page-users')?.classList.contains('active')) renderUsers();
    });
}

function updateDashboardStats() {
    const active = members.filter(m => m.status === 'Active').length;
    const expired = members.filter(m => m.status === 'Expired').length;
    
    let totalRevenue = 0;
    let arrears = 0;
    let transCount = invoices.length;
    
    invoices.forEach(inv => {
        const paid = Number(inv.paid || inv.amount);
        const amount = Number(inv.amount);
        const balance = amount - paid;
        
        totalRevenue += paid;
        if(balance > 0) arrears += balance;
    });
    
    if(document.getElementById('dash-active')) document.getElementById('dash-active').innerText = active;
    if(document.getElementById('dash-expired')) document.getElementById('dash-expired').innerText = expired;
    if(document.getElementById('dash-revenue')) document.getElementById('dash-revenue').innerText = '$' + totalRevenue.toFixed(2);
    if(document.getElementById('dash-arrears')) document.getElementById('dash-arrears').innerText = '$' + arrears.toFixed(2);
    
    if(document.getElementById('billing-paid')) document.getElementById('billing-paid').innerText = '$' + totalRevenue.toFixed(2);
    if(document.getElementById('billing-unpaid')) document.getElementById('billing-unpaid').innerText = '$' + arrears.toFixed(2);
    if(document.getElementById('billing-trans')) document.getElementById('billing-trans').innerText = transCount + ' Trans';
}

function renderExpiring() {
    const expiryList = document.getElementById('expiry-list');
    if(!expiryList) return;
    expiryList.innerHTML = '';
    
    const today = new Date();
    let expiringCount = 0;
    
    members.forEach(m => {
        if (m.status === 'Active' && m.joinDate) {
            const joinDate = new Date(m.joinDate);
            const daysDiff = (today - joinDate) / (1000 * 60 * 60 * 24);
            let limit = (m.type === '6-Months') ? 180 : (m.duration ? Number(m.duration) : 30);
            
            const daysLeft = Math.ceil(limit - daysDiff);
            
            if (daysLeft >= 0 && daysLeft <= 5) {
                expiringCount++;
                const li = document.createElement('li');
                li.className = 'px-6 py-4 hover:bg-gray-50 dark:hover:bg-dark-700 transition-colors flex justify-between items-center';
                li.innerHTML = `
                    <div class="flex items-center">
                        <div class="h-10 w-10 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center font-bold mr-3">
                            ${m.name.charAt(0)}
                        </div>
                        <div>
                            <p class="font-semibold text-gray-900 dark:text-white">${m.name}</p>
                            <p class="text-xs text-red-500 font-bold">${daysLeft === 0 ? 'Maanta ayuu dhacayaa!' : daysLeft + ' casho ayaa u hadhsan'}</p>
                        </div>
                    </div>
                `;
                expiryList.appendChild(li);
            }
        }
    });
    
    if(expiringCount === 0) {
        expiryList.innerHTML = '<li class="px-6 py-4 text-center text-gray-500 text-sm">Ma jiraan dad waqtigoodu dhow yahay.</li>';
    }
}

function renderRecentActivity() {
    const list = document.getElementById('recent-activity-list');
    if(!list) return;
    list.innerHTML = '';

    const activities = [];

    // Add recent members
    members.slice(0, 5).forEach(m => {
        activities.push({
            type: 'member',
            title: `${m.name} ayaa la diiwaangeliyay`,
            time: m.createdAt ? m.createdAt.toDate().toLocaleString('so-SO') : 'Hadda',
            icon: 'fa-user-plus',
            color: 'bg-green-100 text-green-600',
            rawDate: m.createdAt ? m.createdAt.toDate() : new Date()
        });
    });

    // Add recent invoices
    invoices.slice(0, 5).forEach(inv => {
        if(inv.member === 'Iibka Dukaanka (POS)') return;
        activities.push({
            type: 'invoice',
            title: `Lacag bixin $${inv.paid || inv.amount} (${inv.member})`,
            time: inv.createdAt ? inv.createdAt.toDate().toLocaleString('so-SO') : 'Hadda',
            icon: 'fa-money-bill-wave',
            color: 'bg-blue-100 text-blue-600',
            rawDate: inv.createdAt ? inv.createdAt.toDate() : new Date()
        });
    });

    // Sort by date and take top 5
    const sorted = activities.sort((a, b) => b.rawDate - a.rawDate).slice(0, 5);

    if(sorted.length === 0) {
        list.innerHTML = '<p class="text-center text-gray-500 text-sm py-4">Wax dhaqdhaqaaq ah ma jiro.</p>';
        return;
    }

    sorted.forEach(act => {
        const div = document.createElement('div');
        div.className = 'mb-6 ml-6';
        div.innerHTML = `
            <span class="absolute flex items-center justify-center w-6 h-6 ${act.color} rounded-full -left-3 ring-8 ring-white dark:ring-dark-800">
                <i class="fa-solid ${act.icon} text-xs"></i>
            </span>
            <h4 class="mb-1 text-sm font-semibold text-gray-900 dark:text-white">${act.title}</h4>
            <time class="block mb-2 text-xs font-normal leading-none text-gray-400 dark:text-gray-500">${act.time}</time>
        `;
        list.appendChild(div);
    });
}

// Search Logic
window.searchMembers = function() {
    const term = document.getElementById('search-member')?.value.toLowerCase() || '';
    renderMembers(term);
}

window.searchBilling = function() {
    const term = document.getElementById('search-billing')?.value.toLowerCase() || '';
    renderInvoices(term);
}

window.searchReports = function() {
    const term = document.getElementById('search-reports')?.value.toLowerCase() || '';
    renderReports(term);
}

function renderMembers(searchTerm = '') {
    const tbody = document.getElementById('members-table-body');
    if(!tbody) return;
    tbody.innerHTML = '';
    
    const filtered = members.filter(m => 
        m.name.toLowerCase().includes(searchTerm) || 
        m.phone.toLowerCase().includes(searchTerm) ||
        m.id.toLowerCase().includes(searchTerm)
    );
    
    filtered.forEach((member, index) => {
        const statusClass = member.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800';
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b dark:bg-dark-800 dark:border-dark-700 hover:bg-gray-50 dark:hover:bg-dark-700';
        tr.innerHTML = `
            <th scope="row" class="px-6 py-4 font-medium text-gray-900 whitespace-nowrap dark:text-white cursor-pointer hover:underline text-brand-600" onclick="openStatement('${member.name}')">
                <div class="flex items-center">
                    <div class="h-8 w-8 rounded-full bg-brand-100 text-brand-600 flex items-center justify-center font-bold mr-3">${member.name ? member.name.charAt(0) : 'U'}</div>
                    ${member.name}
                </div>
            </th>
            <td class="px-6 py-4 font-bold text-gray-500">${index + 1}</td>
            <td class="px-6 py-4">${member.phone}</td>
            <td class="px-6 py-4 font-semibold">${member.type}</td>
            <td class="px-6 py-4 text-xs font-medium">${member.gender || '-'} / ${member.shift || '-'}</td>
            <td class="px-6 py-4"><span class="text-xs font-medium px-2.5 py-0.5 rounded ${statusClass}">${member.status}</span></td>
            <td class="px-6 py-4">
                <button onclick="openEditMember('${member.id}')" class="text-brand-600 hover:underline mr-3"><i class="fa-solid fa-pen"></i></button>
                <button onclick="deleteDoc('members', '${member.id}')" class="text-red-600 hover:underline"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderInvoices(searchTerm = '') {
    const tbody = document.getElementById('invoices-table-body');
    if(!tbody) return;
    tbody.innerHTML = '';
    
    const filtered = invoices.filter(inv => 
        inv.member.toLowerCase().includes(searchTerm) || 
        inv.id.toLowerCase().includes(searchTerm) ||
        (inv.month && inv.month.includes(searchTerm))
    );
    
    filtered.forEach((inv, index) => {
        const amount = Number(inv.amount);
        const paid = Number(inv.paid || inv.amount);
        const balance = amount - paid;
        
        let statusText = 'La bixiyay';
        let statusClass = 'bg-green-100 text-green-800';
        
        if (balance > 0) {
            statusText = 'Dhiman';
            statusClass = 'bg-red-100 text-red-800';
        } else if (balance < 0) {
            statusText = 'Advance';
            statusClass = 'bg-blue-100 text-blue-800';
        }

        let displayMonth = inv.date;
        if(inv.month) {
            const dateObj = new Date(inv.month + "-01");
            displayMonth = dateObj.toLocaleDateString('so-SO', { month: 'short', year: 'numeric' });
        } else if(inv.date && inv.date.length > 7) {
            const dateObj = new Date(inv.date);
            displayMonth = dateObj.toLocaleDateString('so-SO', { month: 'short', year: 'numeric' });
        }

        let balanceText = `$${balance}`;
        if(balance < 0) balanceText = `+$${Math.abs(balance)} (Dheeri)`;
        if(balance === 0) balanceText = '$0';

        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b dark:bg-dark-800 dark:border-dark-700 hover:bg-gray-50 dark:hover:bg-dark-700';
        tr.innerHTML = `
            <td class="px-6 py-4 font-bold text-gray-500">${index + 1}</td>
            <td class="px-6 py-4 font-bold cursor-pointer hover:underline" onclick="openStatement('${inv.member}')">${inv.member}</td>
            <td class="px-6 py-4 font-bold text-gray-900 dark:text-white">$${amount}</td>
            <td class="px-6 py-4 font-bold text-green-600">$${paid}</td>
            <td class="px-6 py-4 font-bold text-red-500">${balanceText}</td>
            <td class="px-6 py-4 font-semibold text-brand-600">${displayMonth}</td>
            <td class="px-6 py-4"><span class="text-xs font-medium px-2.5 py-0.5 rounded ${statusClass}">${statusText}</span></td>
            <td class="px-6 py-4"><button onclick="deleteDoc('invoices', '${inv.id}')" class="text-red-600 hover:underline"><i class="fa-solid fa-trash"></i></button></td>
        `;
        tbody.appendChild(tr);
    });
}

function renderReports(searchTerm = '') {
    const currentYear = new Date().getFullYear().toString();
    
    let yearlyRev = 0;
    let posRev = 0;
    let totalArrears = 0;
    
    const monthlyData = {};
    
    invoices.forEach(inv => {
        const amount = Number(inv.amount) || 0;
        const paid = Number(inv.paid !== undefined ? inv.paid : inv.amount) || 0;
        const balance = amount - paid;
        
        if (balance > 0) totalArrears += balance;
        
        const isPOS = inv.member === 'Iibka Dukaanka (POS)';
        const dateStr = inv.date || '';
        if (dateStr.startsWith(currentYear)) {
            yearlyRev += paid;
            if (isPOS) posRev += paid;
        }
        
        const monthKey = inv.month || (dateStr.length >= 7 ? dateStr.substring(0,7) : 'Unknown');
        if (!monthlyData[monthKey]) {
            monthlyData[monthKey] = { gymPaid: 0, posPaid: 0, totalPaid: 0, arrears: 0, rawMonth: monthKey };
        }
        
        if (isPOS) monthlyData[monthKey].posPaid += paid;
        else monthlyData[monthKey].gymPaid += paid;
        
        monthlyData[monthKey].totalPaid += paid;
        if (balance > 0) monthlyData[monthKey].arrears += balance;
    });
    
    if(document.getElementById('report-yearly-rev')) document.getElementById('report-yearly-rev').innerText = '$' + yearlyRev.toFixed(2);
    if(document.getElementById('report-pos-rev')) document.getElementById('report-pos-rev').innerText = '$' + posRev.toFixed(2);
    if(document.getElementById('report-total-members')) document.getElementById('report-total-members').innerText = members.length;
    if(document.getElementById('report-total-arrears')) document.getElementById('report-total-arrears').innerText = '$' + totalArrears.toFixed(2);
    
    const tbody = document.getElementById('reports-table-body');
    if(!tbody) return;
    tbody.innerHTML = '';
    
    let sortedMonths = Object.keys(monthlyData).sort().reverse();
    
    // Filter
    if (searchTerm) {
        sortedMonths = sortedMonths.filter(m => {
            let displayM = m;
            if(m !== 'Unknown') {
                const dateObj = new Date(m + "-01");
                displayM = dateObj.toLocaleDateString('so-SO', { month: 'long', year: 'numeric' });
            }
            return displayM.toLowerCase().includes(searchTerm) || m.includes(searchTerm);
        });
    }
    
    sortedMonths.forEach(month => {
        const data = monthlyData[month];
        let displayMonth = month;
        if(month !== 'Unknown') {
            const dateObj = new Date(month + "-01");
            displayMonth = dateObj.toLocaleDateString('so-SO', { month: 'long', year: 'numeric' });
        }
        
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b dark:bg-dark-800 dark:border-dark-700 hover:bg-gray-50 dark:hover:bg-dark-700 cursor-pointer';
        tr.onclick = () => openMonthlyDetail(month, displayMonth);
        tr.innerHTML = `
            <td class="px-6 py-4 font-bold text-gray-900 dark:text-white capitalize flex items-center justify-between">
                ${displayMonth}
                <i class="fa-solid fa-chevron-right text-gray-300 text-xs"></i>
            </td>
            <td class="px-6 py-4 font-medium text-brand-600">$${data.gymPaid.toFixed(2)}</td>
            <td class="px-6 py-4 font-medium text-blue-600">$${data.posPaid.toFixed(2)}</td>
            <td class="px-6 py-4 font-bold text-green-600">$${data.totalPaid.toFixed(2)}</td>
            <td class="px-6 py-4 font-bold text-red-500">$${data.arrears.toFixed(2)}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderStaff() {
    const container = document.getElementById('staff-cards-container');
    if(!container) return;
    container.innerHTML = '';
    staff.forEach(person => {
        const statusDot = person.status === 'Present' ? 'bg-green-500' : 'bg-red-500';
        const card = document.createElement('div');
        card.className = 'bg-white dark:bg-dark-800 rounded-xl border border-gray-100 dark:border-dark-700 p-6 flex flex-col items-center text-center shadow-sm relative';
        card.innerHTML = `
            <button onclick="deleteDoc('staff', '${person.id}')" class="absolute top-4 left-4 text-gray-300 hover:text-red-500"><i class="fa-solid fa-trash"></i></button>
            <div class="absolute top-4 right-4 flex items-center space-x-1"><span class="h-2 w-2 rounded-full ${statusDot}"></span><span class="text-xs text-gray-500">${person.status}</span></div>
            <img class="h-24 w-24 rounded-full object-cover mb-4 border-4 border-gray-50" src="https://ui-avatars.com/api/?name=${person.name.replace(' ', '+')}&background=random&color=fff">
            <h3 class="text-lg font-bold text-gray-900 dark:text-white mb-1">${person.name}</h3>
            <p class="text-brand-600 text-sm font-medium mb-4">${person.role}</p>
        `;
        container.appendChild(card);
    });
}

function renderProducts() {
    const container = document.getElementById('products-container');
    if(!container) return;
    container.innerHTML = '';
    products.forEach(product => {
        const card = document.createElement('div');
        card.className = 'bg-white dark:bg-dark-800 rounded-xl border border-gray-100 dark:border-dark-700 p-4 shadow-sm hover:shadow-md cursor-pointer relative group';
        card.onclick = () => addToCart(product.id);
        card.innerHTML = `
            <button onclick="event.stopPropagation(); deleteDoc('products', '${product.id}')" class="absolute top-2 right-2 text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity z-10"><i class="fa-solid fa-trash"></i></button>
            <div class="h-32 w-full bg-gray-50 dark:bg-dark-700 rounded-lg mb-4 flex items-center justify-center text-4xl text-brand-500"><i class="fa-solid ${product.img || 'fa-box'}"></i></div>
            <div class="flex justify-between items-start mb-1"><h3 class="font-bold leading-tight">${product.name}</h3><span class="font-bold text-brand-600">$${product.price}</span></div>
            <div class="flex justify-between text-xs text-gray-500"><span>${product.category}</span><span>Stock: ${product.stock}</span></div>
        `;
        container.appendChild(card);
    });
}

window.addToCart = function(productId) {
    const product = products.find(p => p.id === productId);
    const existingItem = cart.find(item => item.id === productId);
    if (existingItem) existingItem.qty += 1;
    else cart.push({ ...product, qty: 1 });
    renderCart();
}

window.removeFromCart = function(productId) {
    cart = cart.filter(item => item.id !== productId);
    renderCart();
}

function renderCart() {
    const container = document.getElementById('cart-container');
    const subtotalEl = document.getElementById('cart-subtotal');
    const totalEl = document.getElementById('cart-total');
    if(!container) return;
    
    if (cart.length === 0) {
        container.innerHTML = '<div class="text-center text-gray-500 mt-10"><i class="fa-solid fa-cart-shopping text-4xl mb-3 opacity-50"></i><p>Gaadhigu waa madhan yahay</p></div>';
        subtotalEl.innerText = '$0.00'; totalEl.innerText = '$0.00';
        return;
    }
    
    container.innerHTML = '';
    let total = 0;
    cart.forEach(item => {
        const itemTotal = item.price * item.qty;
        total += itemTotal;
        const div = document.createElement('div');
        div.className = 'flex justify-between items-center p-3 bg-gray-50 dark:bg-dark-700 rounded-lg';
        div.innerHTML = `
            <div class="flex-1"><h4 class="font-semibold text-sm">${item.name}</h4><p class="text-xs text-brand-600">$${item.price} x ${item.qty}</p></div>
            <div class="flex items-center space-x-3"><span class="font-bold">$${itemTotal.toFixed(2)}</span><button onclick="removeFromCart('${item.id}')" class="text-red-500"><i class="fa-solid fa-xmark"></i></button></div>
        `;
        container.appendChild(div);
    });
    subtotalEl.innerText = '$' + total.toFixed(2);
    totalEl.innerText = '$' + total.toFixed(2);
}

window.checkoutCart = async function() {
    if(cart.length === 0) return alert("Gaadhigu waa madhan yahay!");
    let total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    
    const btn = document.querySelector('button[onclick="checkoutCart()"]');
    btn.disabled = true; btn.innerText = "Waa la bixinayaa...";
    
    try {
        await db.collection("invoices").add({
            member: 'Iibka Dukaanka (POS)',
            amount: total,
            paid: total,
            status: 'Paid',
            date: new Date().toISOString().split('T')[0],
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        cart = [];
        renderCart();
        alert("Iibku si guul leh ayuu u dhacay!");
    } catch (e) {
        alert("Cilad ayaa dhacday.");
    } finally {
        btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check-circle mr-2"></i> Bixi Lacagta';
    }
}

async function handleFormSubmit(e, collectionName, modalId, getData) {
    e.preventDefault();
    try {
        const data = getData();
        db.collection(collectionName).add({ ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() })
          .catch(err => console.error(err));
        closeModal(modalId); 
        e.target.reset();
    } catch (err) { console.error(err); }
}

document.getElementById('add-member-form').addEventListener('submit', e => {
    e.preventDefault();
    try {
        const name = document.getElementById('m-name').value;
        const phone = document.getElementById('m-phone').value;
        const type = document.getElementById('m-type').value;
        const duration = Number(document.getElementById('m-duration').value);
        const price = Number(document.getElementById('m-price').value);
        const weight = document.getElementById('m-weight').value || '-';
        const health = document.getElementById('m-health').value || 'None';
        const gender = document.getElementById('m-gender').value;
        const shift = document.getElementById('m-shift').value;
        const paidAmount = Number(document.getElementById('m-paid').value || 0);
        const joinDate = new Date().toISOString().split('T')[0];
        
        db.collection('members').add({
            name, phone, type, duration, price, weight, health, gender, shift, status: 'Active', joinDate,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(err => console.error(err));
        
        const currentMonth = joinDate.substring(0, 7);
        db.collection('invoices').add({
            member: name, amount: price, paid: paidAmount, status: (paidAmount >= price) ? 'Paid' : 'Unpaid', 
            date: joinDate, month: currentMonth,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(err => console.error(err));

        closeModal('member-modal'); 
        e.target.reset();
    } catch (err) { console.error(err); }
});

document.getElementById('edit-member-form').addEventListener('submit', e => {
    e.preventDefault();
    try {
        const id = document.getElementById('e-id').value;
        const name = document.getElementById('e-name').value;
        const phone = document.getElementById('e-phone').value;
        const type = document.getElementById('e-type').value;
        const duration = Number(document.getElementById('e-duration').value);
        const status = document.getElementById('e-status').value;
        const gender = document.getElementById('e-gender').value;
        const shift = document.getElementById('e-shift').value;
        
        const oldMember = members.find(m => m.id === id);
        let updateData = { name, phone, type, duration, status, gender, shift };
        
        if (oldMember && oldMember.status === 'Expired' && status === 'Active') {
            updateData.joinDate = new Date().toISOString().split('T')[0];
        }
        
        db.collection('members').doc(id).update(updateData)
          .catch(err => console.error(err));
          
        closeModal('edit-member-modal');
    } catch (err) { console.error(err); }
});

document.getElementById('add-staff-form').addEventListener('submit', e => handleFormSubmit(e, 'staff', 'staff-modal', () => ({
    name: document.getElementById('s-name').value, role: document.getElementById('s-role').value,
    phone: document.getElementById('s-phone').value, status: 'Present'
})));

document.getElementById('add-product-form').addEventListener('submit', e => handleFormSubmit(e, 'products', 'product-modal', () => ({
    name: document.getElementById('p-name').value, price: Number(document.getElementById('p-price').value),
    stock: Number(document.getElementById('p-stock').value), category: document.getElementById('p-category').value,
    img: document.getElementById('p-category').value === 'Cabitaan' ? 'fa-bottle-water' : 'fa-box'
})));

document.getElementById('add-invoice-form').addEventListener('submit', e => handleFormSubmit(e, 'invoices', 'invoice-modal', () => ({
    member: document.getElementById('i-member').value, 
    amount: Number(document.getElementById('i-amount').value),
    paid: Number(document.getElementById('i-paid').value),
    status: document.getElementById('i-status').value, 
    month: document.getElementById('i-month').value, 
    date: new Date().toISOString().split('T')[0]
})));

window.deleteDoc = async function(collectionName, id) {
    if(confirm("Ma hubtaa inaad tirtirto?")) await db.collection(collectionName).doc(id).delete();
}

window.openEditMember = function(id) {
    const member = members.find(m => m.id === id);
    if(member) {
        document.getElementById('e-id').value = member.id;
        document.getElementById('e-name').value = member.name;
        document.getElementById('e-phone').value = member.phone;
        document.getElementById('e-type').value = member.type || '';
        document.getElementById('e-duration').value = member.duration || 30;
        document.getElementById('e-status').value = member.status;
        document.getElementById('e-gender').value = member.gender || 'Rag';
        document.getElementById('e-shift').value = member.shift || 'Subax';
        openModal('edit-member-modal');
    }
}

// Statement and Export
window.openStatement = function(memberName) {
    document.getElementById('st-member-name').innerText = 'Dhaqdhaqaaqa (Statement): ' + memberName;
    const tbody = document.getElementById('statement-tbody');
    tbody.innerHTML = '';
    
    const memberInvoices = invoices.filter(inv => inv.member === memberName);
    
    if(memberInvoices.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="px-6 py-4 text-center">Xog lama helin</td></tr>';
    } else {
        memberInvoices.forEach(inv => {
            const amount = Number(inv.amount);
            const paid = Number(inv.paid || inv.amount);
            const balance = amount - paid;
            let statusClass = balance > 0 ? 'text-red-500' : 'text-green-500';
            
            const tr = document.createElement('tr');
            tr.className = 'bg-white border-b dark:bg-dark-800 dark:border-dark-700 hover:bg-gray-50';
            tr.innerHTML = `
                <td class="px-6 py-4">${inv.date}</td>
                <td class="px-6 py-4">${inv.month || '-'}</td>
                <td class="px-6 py-4 font-bold">$${amount}</td>
                <td class="px-6 py-4 font-bold text-green-600">$${paid}</td>
                <td class="px-6 py-4 font-bold ${statusClass}">$${balance}</td>
            `;
            tbody.appendChild(tr);
        });
    }
    
    openModal('statement-modal');
}

function renderUsers() {
    const tbody = document.getElementById('users-table-body');
    if(!tbody) return;
    tbody.innerHTML = '';
    
    systemUsers.forEach(u => {
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b dark:bg-dark-800 dark:border-dark-700 hover:bg-gray-50';
        tr.innerHTML = `
            <td class="px-6 py-4 font-medium text-gray-900 dark:text-white">${u.name}</td>
            <td class="px-6 py-4">${u.email}</td>
            <td class="px-6 py-4"><span class="px-2 py-1 bg-brand-50 text-brand-600 rounded text-xs font-bold">${u.role}</span></td>
            <td class="px-6 py-4">
                <button onclick="deleteDoc('users', '${u.id}')" class="text-red-500 hover:underline ${u.id === auth.currentUser.uid ? 'hidden' : ''}"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

document.getElementById('add-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('u-name').value;
    const email = document.getElementById('u-email').value;
    const pass = document.getElementById('u-password').value;
    const role = document.getElementById('u-role').value;

    alert("FIIRO GAAR AH: Client-side creation of other users requires Firebase Admin SDK. For now, this user will be added to the database list, but they must sign up or be created in the Firebase Console to login.");

    try {
        await db.collection('users').add({
            name, email, role, createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        closeModal('user-mgmt-modal');
        e.target.reset();
    } catch (err) { console.error(err); }
});

window.exportTableToExcel = function(tableId, filename = '') {
    let downloadLink;
    let dataType = 'application/vnd.ms-excel';
    let tableSelect = document.getElementById(tableId);
    let tableHTML = tableSelect.outerHTML.replace(/ /g, '%20');
    
    filename = filename ? filename+'.xls' : 'xogta_gym.xls';
    downloadLink = document.createElement("a");
    document.body.appendChild(downloadLink);
    
    if(navigator.msSaveOrOpenBlob){
        let blob = new Blob(['\ufeff', tableHTML], { type: dataType });
        navigator.msSaveOrOpenBlob(blob, filename);
    } else {
        downloadLink.href = 'data:' + dataType + ', ' + tableHTML;
        downloadLink.download = filename;
        downloadLink.click();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    // Initial check for layout
    if(!auth.currentUser) {
        document.getElementById('login-page').classList.remove('hidden');
        document.getElementById('app-layout').classList.add('hidden');
    }

    // Mobile Menu Toggle
    const mobileBtn = document.getElementById('mobile-menu-btn');
    const backdrop = document.getElementById('sidebar-backdrop');
    if(mobileBtn) mobileBtn.onclick = () => toggleSidebar(true);
    if(backdrop) backdrop.onclick = () => toggleSidebar(false);
});

function toggleSidebar(show) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if(show) {
        sidebar.classList.add('show-sidebar');
        backdrop.classList.add('show-backdrop');
        backdrop.classList.remove('hidden');
    } else {
        sidebar.classList.remove('show-sidebar');
        backdrop.classList.remove('show-backdrop');
        backdrop.classList.add('hidden');
    }
}

window.openMonthlyDetail = function(rawMonth, displayMonth) {
    document.getElementById('report-detail-title').innerText = `Faahfaahinta: ${displayMonth}`;
    const paidList = document.getElementById('report-detail-paid');
    const unpaidList = document.getElementById('report-detail-unpaid');
    
    paidList.innerHTML = '';
    unpaidList.innerHTML = '';

    // Filter invoices for this month
    const monthInvoices = invoices.filter(inv => {
        const invMonth = inv.month || (inv.date && inv.date.length >= 7 ? inv.date.substring(0,7) : 'Unknown');
        return invMonth === rawMonth;
    });

    // 1. Who paid (Gym members)
    const gymPayments = monthInvoices.filter(inv => inv.member !== 'Iibka Dukaanka (POS)');
    
    if(gymPayments.length === 0) {
        paidList.innerHTML = '<p class="text-gray-500 italic">Ma jiraan lacago la helay bishan.</p>';
    } else {
        gymPayments.forEach(inv => {
            const div = document.createElement('div');
            div.className = 'flex justify-between p-2 bg-white dark:bg-dark-800 rounded border border-gray-100 dark:border-dark-700';
            div.innerHTML = `
                <span>${inv.member}</span>
                <span class="font-bold text-green-600">$${Number(inv.paid || inv.amount).toFixed(2)}</span>
            `;
            paidList.appendChild(div);
        });
    }

    // 2. Who has debt (Invoices with balance > 0)
    const debtInvoices = gymPayments.filter(inv => (Number(inv.amount) - Number(inv.paid || inv.amount)) > 0);
    
    if(debtInvoices.length === 0) {
        unpaidList.innerHTML = '<p class="text-gray-500 italic text-center py-4">Ma jiraan dad deyn lagu leeyahay bishan.</p>';
    } else {
        debtInvoices.forEach(inv => {
            const balance = Number(inv.amount) - Number(inv.paid || inv.amount);
            const div = document.createElement('div');
            div.className = 'flex justify-between p-2 bg-white dark:bg-dark-800 rounded border border-gray-100 dark:border-dark-700';
            div.innerHTML = `
                <span>${inv.member}</span>
                <span class="font-bold text-red-600">$${balance.toFixed(2)}</span>
            `;
            unpaidList.appendChild(div);
        });
    }

    openModal('report-detail-modal');
}
