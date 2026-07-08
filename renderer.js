// App State Variables
let ridersMap = new Map(); // employeeName -> Array of shift objects
let activeFilter = 'all';
let selectedCompany = 'all';
let searchQuery = '';
let selectedRider = null;
let use12HourFormat = false;

// DOM Elements
const splashScreen = document.getElementById('splash-screen');
const splashStatus = document.getElementById('splash-status');
const importBtn = document.getElementById('import-btn');
const timeFormatCheckbox = document.getElementById('time-format-checkbox');
const searchInput = document.getElementById('search-input');
const companyFilter = document.getElementById('company-filter');
const filterTabs = document.querySelectorAll('.filter-tab');
const ridersList = document.getElementById('riders-list');
const currentFilename = document.getElementById('current-filename');



const noSelectionEl = document.getElementById('no-selection');
const riderDetailsEl = document.getElementById('rider-details');
const detailRiderName = document.getElementById('detail-rider-name');
const detailRiderId = document.getElementById('detail-rider-id');
const copyNameBtn = document.getElementById('copy-name-btn');
const copyIdBtn = document.getElementById('copy-id-btn');

const metricTotalShifts = document.getElementById('metric-total-shifts');
const metricTotalHours = document.getElementById('metric-total-hours');
const metricAttendanceRate = document.getElementById('metric-attendance-rate');
const shiftsContainer = document.getElementById('shifts-container');
const toastEl = document.getElementById('toast');

const countAllEl = document.getElementById('count-all');
const countNoShiftsEl = document.getElementById('count-no-shifts');

// Init Event Listeners
document.addEventListener('DOMContentLoaded', async () => {
  // Load settings from localStorage
  const savedFormat = localStorage.getItem('use12HourFormat');
  if (savedFormat !== null) {
    use12HourFormat = savedFormat === 'true';
    timeFormatCheckbox.checked = use12HourFormat;
  }

  // Attempt to load existing review-iq-Kirkuk.csv
  const response = await window.api.loadActiveCSV();
  
  // Initialize and check for updates silently on startup
  window.api.checkForUpdates();

  // Handle first-launch welcome alert banner
  try {
    const config = await window.api.getUpdaterConfig();
    const currentVersion = config.currentVersion;
    if (currentVersion) {
      const lastKnownVersion = localStorage.getItem('lastKnownVersion');
      
      // If it's a new version, display the welcome modal
      if (lastKnownVersion && lastKnownVersion !== currentVersion) {
        const welcomeModal = document.getElementById('welcome-modal');
        const welcomeVersionTag = document.getElementById('welcome-version-tag');
        const closeWelcomeBtn = document.getElementById('close-welcome-btn');
        
        welcomeVersionTag.textContent = currentVersion;
        welcomeModal.classList.remove('hidden');
        
        closeWelcomeBtn.addEventListener('click', () => {
          welcomeModal.classList.add('hidden');
        });
      }
      // Save current version as known version
      localStorage.setItem('lastKnownVersion', currentVersion);
    }
  } catch (e) {
    console.error('Welcome modal error:', e);
  }

  // Introduce a slight delay (750ms) to ensure smooth transition
  setTimeout(() => {
    if (response.success) {
      currentFilename.textContent = response.filename;
      processCSVContent(response.data);
    } else {
      currentFilename.textContent = "Import a CSV file";
    }
    
    // Hide splash screen
    splashScreen.classList.add('fade-out');
  }, 750);
});



// Import button action
importBtn.addEventListener('click', async () => {
  const result = await window.api.importNewCSV();
  if (result && result.success) {
    currentFilename.textContent = result.filename;
    processCSVContent(result.data);
    showToast('New CSV active. Previous archived!');
  } else if (result && result.error) {
    alert('Error importing file: ' + result.error);
  }
});

// Settings switch
timeFormatCheckbox.addEventListener('change', (e) => {
  use12HourFormat = e.target.checked;
  localStorage.setItem('use12HourFormat', use12HourFormat);
  if (selectedRider) {
    renderRiderDetails(selectedRider);
  }
});

// Filter selection
filterTabs.forEach(tab => {
  tab.addEventListener('click', (e) => {
    filterTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    activeFilter = tab.getAttribute('data-filter');
    renderRidersList();
  });
});

// Search input
searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value.toLowerCase().trim();
  renderRidersList();
});

// Company dropdown filter listener
companyFilter.addEventListener('change', (e) => {
  selectedCompany = e.target.value;
  renderRidersList();
});


// Copy credentials to clipboard
copyNameBtn.addEventListener('click', () => {
  if (selectedRider) {
    navigator.clipboard.writeText(selectedRider.name);
    showToast('Name copied to clipboard!');
  }
});

copyIdBtn.addEventListener('click', () => {
  if (selectedRider) {
    navigator.clipboard.writeText(selectedRider.id);
    showToast('ID copied to clipboard!');
  }
});

// Toast notification helper
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 2500);
}

// Custom CSV Parser to handle double quotes & fields
function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  // Parse header
  const header = parseCSVLine(lines[0]);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const row = {};
    header.forEach((col, idx) => {
      row[col] = values[idx] || '';
    });
    rows.push(row);
  }
  return rows;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result.map(s => s.replace(/^"|"$/g, '').trim());
}

// Process CSV to map riders and their shifts
function processCSVContent(csvText) {
  const parsedRows = parseCSV(csvText);
  ridersMap.clear();
  const companiesSet = new Set();

  parsedRows.forEach(row => {
    const rawName = row['employee name'] || 'Unknown Rider';
    const riderId = row['employee id'] || 'Unknown ID';

    // Parse the company code suffix (e.g. "Ali Hussain Edan - HR" -> Company: "HR")
    let companyName = 'Unknown';
    const parts = rawName.split(/\s*-\s*/);
    if (parts.length > 1) {
      companyName = parts[parts.length - 1].trim();
    }
    companiesSet.add(companyName);

    // Clean name by removing the company code suffix
    const cleanName = rawName.replace(/\s*-\s*[A-Za-z0-9]{2,10}\s*$/, '').trim();

    if (!ridersMap.has(cleanName)) {
      ridersMap.set(cleanName, {
        name: cleanName,
        id: riderId,
        company: companyName,
        shifts: []
      });
    }

    // Only add valid shifts
    if (row['shift id']) {
      ridersMap.get(cleanName).shifts.push({
        shiftId: row['shift id'],
        plannedStart: row['planned start time'],
        plannedEnd: row['planned end time'],
        plannedStartDate: row['planned start date'],
        plannedEndDate: row['planned end date'],
        plannedDuration: row['planned duration'],
        actualStart: row['actual start time'],
        actualEnd: row['actual end time'],
        actualStartDate: row['actual start date'],
        actualEndDate: row['actual end date'],
        actualDuration: row['actual duration'],
        status: row['shift status'],
        tag: row['shift tag']
      });
    }
  });

  // Populate company select filter dropdown options
  populateCompanyDropdown(Array.from(companiesSet));

  // Sort each rider's shifts chronologically
  for (const rider of ridersMap.values()) {
    rider.shifts.sort((a, b) => {
      const dateA = new Date(`${a.plannedStartDate}T${a.plannedStart}`);
      const dateB = new Date(`${b.plannedStartDate}T${b.plannedStart}`);
      return dateA - dateB;
    });
  }

  // De-select current rider
  selectedRider = null;
  noSelectionEl.classList.remove('hidden');
  riderDetailsEl.classList.add('hidden');

  // Update lists and counters
  updateCounters();
  renderRidersList();
}

function populateCompanyDropdown(companies) {
  // Reset select menu
  companyFilter.innerHTML = '<option value="all">All Companies</option>';
  
  // Sort companies alphabetically
  companies.sort();

  companies.forEach(company => {
    const opt = document.createElement('option');
    opt.value = company;
    opt.textContent = company;
    companyFilter.appendChild(opt);
  });
}


function updateCounters() {
  let total = 0;
  let noShifts = 0;

  for (const rider of ridersMap.values()) {
    total++;
    // Check if the rider has no scheduled shifts (all shifts are unscheduled/cancelled/non-published)
    // Or if their active shifts list is empty. We define "no-shifts" as not having any shifts with PUBLISHED or EVALUATED status.
    const activeShiftsCount = rider.shifts.filter(s => s.status === 'PUBLISHED' || s.status === 'EVALUATED').length;
    if (activeShiftsCount === 0) {
      noShifts++;
    }
  }

  countAllEl.textContent = total;
  countNoShiftsEl.textContent = noShifts;
}

// Render the Sidebar List of Riders
function renderRidersList() {
  ridersList.innerHTML = '';
  const list = Array.from(ridersMap.values());

  const filteredList = list.filter(rider => {
    // Search query filter
    const matchesSearch = rider.name.toLowerCase().includes(searchQuery) || rider.id.toLowerCase().includes(searchQuery);
    if (!matchesSearch) return false;

    // Company filter dropdown match
    if (selectedCompany !== 'all' && rider.company !== selectedCompany) {
      return false;
    }

    // Filter tab toggle (All vs Unscheduled)
    if (activeFilter === 'no-shifts') {
      const activeShiftsCount = rider.shifts.filter(s => s.status === 'PUBLISHED' || s.status === 'EVALUATED').length;
      return activeShiftsCount === 0;
    }
    return true;
  });


  if (filteredList.length === 0) {
    ridersList.innerHTML = `
      <div class="empty-state">
        <p>No riders match search/filter rules.</p>
      </div>
    `;
    return;
  }

  // Sort alphabetically
  filteredList.sort((a, b) => a.name.localeCompare(b.name));

  filteredList.forEach(rider => {
    const card = document.createElement('div');
    card.className = 'rider-card';
    if (selectedRider && selectedRider.id === rider.id) {
      card.classList.add('selected');
    }

    const activeShifts = rider.shifts.filter(s => s.status === 'PUBLISHED' || s.status === 'EVALUATED');
    const badgeHtml = activeShifts.length > 0 
      ? `<span class="badge badge-info">${activeShifts.length} Shifts</span>`
      : `<span class="badge badge-warning">Unscheduled</span>`;

    card.innerHTML = `
      <div class="rider-card-header">
        <span class="rider-card-name">${rider.name}</span>
        ${badgeHtml}
      </div>
      <div class="rider-card-id">ID: ${rider.id}</div>
    `;

    card.addEventListener('click', () => {
      document.querySelectorAll('.rider-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedRider = rider;
      renderRiderDetails(rider);
    });

    ridersList.appendChild(card);
  });
}

// Formatting dates from YYYY-MM-DD to DD.MM.YYYY
function formatDateString(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return dateStr;
}

// Convert 24-Hour Time (HH:MM) to 12-Hour (HH:MM AM/PM) or keep as-is
function formatTimeString(timeStr) {
  if (!timeStr) return '';
  // Clean decimals if they exist from actual time strings (e.g. 20:08:26.450898 -> 20:08)
  let cleanTime = timeStr.split('.')[0];
  const parts = cleanTime.split(':');
  
  const hours = parseInt(parts[0], 10);
  const minutes = parts[1] || '00';

  if (!use12HourFormat) {
    return `${hours.toString().padStart(2, '0')}:${minutes}`;
  }

  const ampm = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${minutes} ${ampm}`;
}

// Format duration
function formatDuration(durationStr) {
  if (!durationStr) return '0h 00m';
  const parts = durationStr.split(':');
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    return `${hours}h ${minutes.toString().padStart(2, '0')}m`;
  }
  return durationStr;
}

// Render Main Detail Panel for selected rider
function renderRiderDetails(rider) {
  noSelectionEl.classList.add('hidden');
  riderDetailsEl.classList.remove('hidden');

  detailRiderName.textContent = rider.name;
  detailRiderId.textContent = rider.id;
  
  // Set avatar initial
  document.getElementById('profile-initials').textContent = rider.name.charAt(0).toUpperCase();

  // Metrics
  const totalShifts = rider.shifts.length;
  metricTotalShifts.textContent = totalShifts;

  // Calculate Total Working/Scheduled Hours
  let totalMinutes = 0;
  let evaluatedCount = 0;
  let noShowCount = 0;

  rider.shifts.forEach(s => {
    if (s.status === 'EVALUATED') evaluatedCount++;
    if (s.status.includes('NO_SHOW')) noShowCount++;

    const durParts = s.plannedDuration.split(':');
    if (durParts.length >= 2) {
      totalMinutes += (parseInt(durParts[0], 10) * 60) + parseInt(durParts[1], 10);
    }
  });

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  metricTotalHours.textContent = `${hours}h ${mins.toString().padStart(2, '0')}m`;

  const attendanceRate = totalShifts > 0 ? Math.round((evaluatedCount / totalShifts) * 100) : 0;
  metricAttendanceRate.textContent = `${attendanceRate}% Checked`;

  // Render Shift Timeline grouped by Day Cards
  shiftsContainer.innerHTML = '';
  if (rider.shifts.length === 0) {
    shiftsContainer.innerHTML = `<div class="empty-state"><p>No shifts assigned to this rider.</p></div>`;
    return;
  }

  // Group shifts by plannedStartDate
  const groupedShifts = {};
  rider.shifts.forEach((shift, index) => {
    const dateKey = shift.plannedStartDate;
    if (!groupedShifts[dateKey]) {
      groupedShifts[dateKey] = [];
    }
    // Store shift and original index for shift label naming
    groupedShifts[dateKey].push({ shift, index });
  });

  // Get sorted dates
  const sortedDates = Object.keys(groupedShifts).sort();

  sortedDates.forEach(dateKey => {
    const dayGroupEl = document.createElement('div');
    dayGroupEl.className = 'day-group';

    const dayShifts = groupedShifts[dateKey];
    
    // Day Header
    const formattedDate = formatDateString(dateKey);
    const headerEl = document.createElement('div');
    dayGroupEl.appendChild(headerEl);
    headerEl.className = 'day-header';
    headerEl.innerHTML = `
      <span>${formattedDate}</span>
      <span class="day-shift-count">${dayShifts.length} Shift${dayShifts.length > 1 ? 's' : ''}</span>
    `;

    // Render shifts inside this day group card
    dayShifts.forEach(({ shift, index }) => {
      const shiftCard = document.createElement('div');
      shiftCard.className = 'shift-card';
      
      // Status color code mapping
      let statusClass = 'status-published';
      if (shift.status === 'EVALUATED') {
        statusClass = 'status-evaluated';
        shiftCard.classList.add('evaluated');
      } else if (shift.status.includes('PUBLISHED')) {
        statusClass = 'status-published';
        shiftCard.classList.add('published');
      } else if (shift.status.includes('EXCUSED')) {
        statusClass = 'status-excused';
        shiftCard.classList.add('no-show');
      } else {
        statusClass = 'status-unexcused';
        shiftCard.classList.add('no-show');
      }

      // Determine shift title
      const shiftTitle = index === 0 ? 'First Shift' : (index === rider.shifts.length - 1 ? 'Final Shift' : `Shift #${index + 1}`);

      shiftCard.innerHTML = `
        <div class="shift-time-info">
          <span class="shift-label">${shiftTitle}</span>
          <span class="shift-time-range">${formatTimeString(shift.plannedStart)} – ${formatTimeString(shift.plannedEnd)}</span>
        </div>
        <div class="shift-date-info">
          <span class="shift-label">Date Duration</span>
          <span class="shift-date-range">${formatDateString(shift.plannedStartDate)} – ${formatDateString(shift.plannedEndDate)}</span>
        </div>
        <div class="shift-duration-info">
          <span class="shift-label">Planned Time</span>
          <span class="shift-duration">${formatDuration(shift.plannedDuration)}</span>
        </div>
        <div class="shift-status-info">
          <span class="shift-status-pill ${statusClass}">${shift.status.replace(/_/g, ' ')}</span>
        </div>
      `;

      dayGroupEl.appendChild(shiftCard);
    });

    shiftsContainer.appendChild(dayGroupEl);
  });
}

// ==========================================
// DEVELOPER CONSOLE & AUTO-UPDATER EVENTS
// ==========================================

// Update Alert Banner Selectors
const updateAlertBanner = document.getElementById('update-alert-banner');
const updateBannerDesc = document.getElementById('update-banner-desc');
const updateBannerDownloadBtn = document.getElementById('update-banner-download-btn');
const updateBannerInstallBtn = document.getElementById('update-banner-install-btn');
const updateBannerCloseBtn = document.getElementById('update-banner-close-btn');

// User action triggers download update
updateBannerDownloadBtn.addEventListener('click', async () => {
  updateBannerDownloadBtn.classList.add('hidden');
  const res = await window.api.downloadUpdate();
  if (!res.success) {
    alert('Download failed: ' + res.error);
    updateBannerDownloadBtn.classList.remove('hidden');
  }
});


// User installs downloaded update and restarts
updateBannerInstallBtn.addEventListener('click', async () => {
  await window.api.installUpdate();
});

// Dismiss alert banner
updateBannerCloseBtn.addEventListener('click', () => {
  updateAlertBanner.classList.add('hidden');
});

// About Modal Toggle Event Logic
const aboutBtn = document.getElementById('about-btn');
const aboutModal = document.getElementById('about-modal');
const closeAboutBtn = document.getElementById('close-about-btn');
const aboutAppVersion = document.getElementById('about-app-version');

// Query active app version from main process configurations on ready
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const config = await window.api.getUpdaterConfig();
    if (config && config.currentVersion) {
      aboutAppVersion.textContent = config.currentVersion;
    }
  } catch (e) {
    console.warn('Failed to fetch version from updater config:', e);
  }
});

aboutBtn.addEventListener('click', () => {
  aboutModal.classList.remove('hidden');
});

closeAboutBtn.addEventListener('click', () => {
  aboutModal.classList.add('hidden');
});

// Handle updater IPC callback events
window.api.onUpdateStatus(async (data) => {
  console.log('Update status event:', data);

  if (data.status === 'available') {
    // Alert the user that a new version is available and downloading
    updateBannerDesc.textContent = `New Update: Downloading version ${data.info.version}...`;
    updateBannerDownloadBtn.classList.add('hidden');
    updateBannerInstallBtn.classList.add('hidden');
    updateAlertBanner.classList.remove('hidden');

    // Automatically trigger update download in background
    const res = await window.api.downloadUpdate();
    if (!res.success) {
      updateBannerDesc.textContent = `Download error: ${res.error}`;
      updateBannerDownloadBtn.classList.remove('hidden'); // allow retry manually
    }
  } else if (data.status === 'downloaded') {
    // Swap button once asset package is fully downloaded
    updateBannerDesc.textContent = `Update downloaded. Ready to install!`;
    updateBannerInstallBtn.classList.remove('hidden');
    updateBannerDownloadBtn.classList.add('hidden');
    showToast('Update downloaded. Ready to install!');
  }
});





