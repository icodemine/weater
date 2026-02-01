const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const AQI_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

const cityInput = document.getElementById('city-input');
const weatherForm = document.getElementById('weather-form');
const clearBtn = document.getElementById('clear-btn');
const locationBtn = document.getElementById('location-btn');
const mapBtn = document.getElementById('map-btn');
const mapContainer = document.getElementById('map-container');
const mapCenterBtn = document.getElementById('map-center-btn');
const unitToggle = document.getElementById('unit-toggle');
const themeToggle = document.getElementById('theme-toggle');
const favBtn = document.getElementById('fav-btn');
const shareBtn = document.getElementById('share-btn');
const favoritesBar = document.getElementById('favorites-bar');
const chartLoader = document.getElementById('chart-loader');
const ptrIndicator = document.getElementById('ptr-indicator');
const installBtn = document.getElementById('install-btn');
const notifBtn = document.getElementById('notif-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsModal = document.getElementById('settings-modal');
const closeSettingsBtn = document.getElementById('close-settings-btn');

let currentUnit = 'metric'; // 'metric' for Celsius, 'imperial' for Fahrenheit
let currentCity = '';
let currentLat = null;
let currentLon = null;
let favorites = JSON.parse(localStorage.getItem('weatherFavorites')) || [];
let precipChart = null;
let aqiChart = null;
let sunChartCanvas = null;
let map = null;
let marker = null;
let ptrStartY = 0;
let ptrDist = 0;
const PTR_THRESHOLD = 80;
let swipeStartX = 0;
let swipeStartY = 0;
let deferredPrompt;
let lastAlertMsg = '';

// --- Icons (SVGs) ---
const IMG_SUN = 'https://openweathermap.org/img/wn/01d.png';
const IMG_MOON = 'https://openweathermap.org/img/wn/01n.png';
const IMG_RAIN = 'https://openweathermap.org/img/wn/09d.png';
const IMG_THUNDER = 'https://openweathermap.org/img/wn/11d.png';
const IMG_SNOW = 'https://openweathermap.org/img/wn/13d.png';
const ICON_STAR_OUTLINE = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
const ICON_STAR_FILLED = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
const ICON_CHECK = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

// --- Event Listeners ---

weatherForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const city = cityInput.value.trim();
    if (city) fetchWeatherByCity(city);
});

cityInput.addEventListener('input', () => {
    if (cityInput.value.trim()) clearBtn.classList.remove('hidden');
    else clearBtn.classList.add('hidden');
});

clearBtn.addEventListener('click', () => {
    cityInput.value = '';
    clearBtn.classList.add('hidden');
    cityInput.focus();
});

locationBtn.addEventListener('click', () => {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (position) => fetchWeatherByCoords(position.coords.latitude, position.coords.longitude),
            (error) => showError('Unable to retrieve your location.')
        );
    } else {
        showError('Geolocation is not supported by your browser.');
    }
});

mapBtn.addEventListener('click', () => {
    mapContainer.classList.toggle('hidden');
    if (!mapContainer.classList.contains('hidden')) {
        initMap();
    }
});

settingsBtn.addEventListener('click', () => {
    settingsModal.classList.remove('hidden');
});

closeSettingsBtn.addEventListener('click', () => {
    settingsModal.classList.add('hidden');
});

settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
        settingsModal.classList.add('hidden');
    }
});

unitToggle.addEventListener('click', () => {
    currentUnit = currentUnit === 'metric' ? 'imperial' : 'metric';
    unitToggle.textContent = currentUnit === 'metric' ? '°C' : '°F';
    if (currentCity) fetchWeatherByCity(currentCity); // Refresh data
});

mapCenterBtn.addEventListener('click', () => {
    if (map && currentLat && currentLon) {
        map.setView([currentLat, currentLon], 13);
    }
});

themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    themeToggle.innerHTML = isDark ? `<img src="${IMG_SUN}" alt="Light Mode">` : `<img src="${IMG_MOON}" alt="Dark Mode">`;
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
});

shareBtn.addEventListener('click', async () => {
    if (!currentCity) return;
    
    const temp = document.getElementById('temperature').textContent;
    const desc = document.getElementById('description').textContent;
    const feelsLike = document.getElementById('feels-like').textContent;
    
    const text = `Weather in ${currentCity}: ${temp}, ${desc}. Feels like ${feelsLike}.`;
    
    try {
        await navigator.clipboard.writeText(text);
        const originalHTML = shareBtn.innerHTML;
        shareBtn.innerHTML = ICON_CHECK;
        setTimeout(() => shareBtn.innerHTML = originalHTML, 2000);
    } catch (err) {
        console.error('Failed to copy', err);
    }
});

favBtn.addEventListener('click', toggleFavorite);

// --- PWA Install Logic ---

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
});

installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') installBtn.classList.add('hidden');
    deferredPrompt = null;
});

// --- Notification Logic ---

notifBtn.addEventListener('click', () => {
    Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
            notifBtn.classList.add('hidden');
        }
    });
});

// --- Pull to Refresh Logic ---

document.addEventListener('touchstart', (e) => {
    if (window.scrollY === 0) {
        ptrStartY = e.touches[0].clientY;
    }
}, { passive: true });

document.addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY;
    if (window.scrollY === 0 && y > ptrStartY) {
        ptrDist = y - ptrStartY;
        // Add resistance
        if (ptrDist > PTR_THRESHOLD * 2) {
            ptrDist = PTR_THRESHOLD * 2 + (ptrDist - PTR_THRESHOLD * 2) * 0.2;
        }
        
        ptrIndicator.style.height = `${ptrDist}px`;
        ptrIndicator.textContent = ptrDist > PTR_THRESHOLD ? 'Release to refresh' : 'Pull down to refresh';
    }
}, { passive: true });

document.addEventListener('touchend', async () => {
    if (window.scrollY === 0 && ptrDist > PTR_THRESHOLD) {
        ptrIndicator.textContent = 'Refreshing...';
        ptrIndicator.style.height = '50px';
        if (currentLat && currentLon && currentCity) {
            await fetchWeatherData(currentLat, currentLon, currentCity);
        }
    }
    ptrDist = 0;
    ptrIndicator.style.height = '0px';
});

// --- Swipe Navigation Logic ---

document.addEventListener('touchstart', (e) => {
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
}, { passive: true });

document.addEventListener('touchend', (e) => {
    const swipeEndX = e.changedTouches[0].clientX;
    const swipeEndY = e.changedTouches[0].clientY;
    const dx = swipeEndX - swipeStartX;
    const dy = swipeEndY - swipeStartY;

    // Thresholds for horizontal swipe
    if (Math.abs(dx) > 50 && Math.abs(dy) < 30) {
        // Ignore if interacting with scrollable elements or map
        if (e.target.closest('.hourly-scroll') || 
            e.target.closest('.favorites') || 
            e.target.closest('#map-view')) {
            return;
        }

        if (dx < 0 && mapContainer.classList.contains('hidden')) {
            // Swipe Left -> Show Map
            mapContainer.classList.remove('hidden');
            initMap();
        } else if (dx > 0 && !mapContainer.classList.contains('hidden')) {
            // Swipe Right -> Hide Map
            mapContainer.classList.add('hidden');
        }
    }
});

// --- Initialization ---

function init() {
    // Register Service Worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./service-worker.js');
    }

    // Check Notification Permission
    if ('Notification' in window && Notification.permission !== 'granted') {
        notifBtn.classList.remove('hidden');
    }

    // Load Theme
    if (localStorage.getItem('theme') === 'dark') {
        document.body.classList.add('dark-mode');
        themeToggle.innerHTML = `<img src="${IMG_SUN}" alt="Light Mode">`;
    }

    // Load Favorites
    renderFavorites();

    // Load Last City or Default
    const lastCity = localStorage.getItem('lastCity');
    if (lastCity) {
        fetchWeatherByCity(lastCity);
    }

    // Auto-refresh every 15 minutes
    setInterval(() => {
        if (currentLat && currentLon && currentCity) {
            fetchWeatherData(currentLat, currentLon, currentCity);
        }
    }, 15 * 60 * 1000);
}

// --- API Functions ---

async function fetchWeatherByCity(city) {
    showLoading(true);
    try {
        // First get coordinates
        const geoRes = await fetch(`${GEO_URL}?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
        const geoData = await geoRes.json();

        if (!geoData.results || geoData.results.length === 0) throw new Error('City not found');

        const { latitude, longitude, name, country } = geoData.results[0];
        const fullName = country ? `${name}, ${country}` : name;
        currentCity = fullName;
        currentLat = latitude;
        currentLon = longitude;
        updateMap(latitude, longitude);
        fetchWeatherData(latitude, longitude, fullName);
    } catch (error) {
        showError(error.message);
        showLoading(false);
    }
}

async function fetchWeatherByCoords(lat, lon) {
    showLoading(true);
    try {
        // Reverse geocoding using OpenStreetMap (Nominatim) since Open-Meteo doesn't have reverse geo
        const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`);
        const geoData = await geoRes.json();
        
        const name = geoData.address.city || geoData.address.town || geoData.address.village || "My Location";
        const country = geoData.address.country;
        const fullName = country ? `${name}, ${country}` : name;
        
        currentCity = fullName;
        currentLat = lat;
        currentLon = lon;
        cityInput.value = fullName;
        updateMap(lat, lon);
        clearBtn.classList.remove('hidden');
        
        fetchWeatherData(lat, lon, fullName);
    } catch (error) {
        showError('Error fetching location name.');
        showLoading(false);
    }
}

async function fetchWeatherData(lat, lon, cityName) {
    try {
        if (chartLoader) chartLoader.classList.remove('hidden');
        const unitParams = currentUnit === 'imperial' 
            ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' 
            : '';

        // Construct URL based on your request, adding visibility and min temp for UI needs
        const query = `${WEATHER_URL}?latitude=${lat}&longitude=${lon}&daily=rain_sum,sunset,sunrise,daylight_duration,uv_index_max,sunshine_duration,uv_index_clear_sky_max,showers_sum,snowfall_sum,precipitation_sum,precipitation_hours,precipitation_probability_max,weather_code,temperature_2m_max,temperature_2m_min&hourly=temperature_2m,showers,rain,cloud_cover_high,cloud_cover_mid,cloud_cover_low,cloud_cover,visibility,relative_humidity_2m,snowfall,snow_depth,cape,uv_index,uv_index_clear_sky,is_day,sunshine_duration,wet_bulb_temperature_2m,total_column_integrated_water_vapour,lifted_index,convective_inhibition,weather_code&current=rain,showers,cloud_cover,precipitation,is_day,apparent_temperature,relative_humidity_2m,temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,visibility,pressure_msl&timezone=auto&past_days=3${unitParams}`;

        const aqiQuery = `${AQI_URL}?latitude=${lat}&longitude=${lon}&current=us_aqi&hourly=us_aqi&timezone=auto`;

        const [res, aqiRes] = await Promise.all([
            fetch(query),
            fetch(aqiQuery)
        ]);

        const data = await res.json();
        const aqiData = await aqiRes.json();

        if (data.error) throw new Error(data.reason);

        updateUI(data, aqiData, cityName);
        saveLastData(data, cityName);
    } catch (error) {
        showError('Error fetching weather data.');
    } finally {
        if (chartLoader) chartLoader.classList.add('hidden');
        showLoading(false);
    }
}

// --- UI Update Functions ---

function updateUI(data, aqiData, cityName) {
    document.getElementById('error-message').classList.add('hidden');
    document.getElementById('weather-info').classList.remove('hidden');

    const current = data.current;
    const daily = data.daily;
    const hourly = data.hourly;

    const weatherDetails = getWeatherDetails(current.weather_code, current.is_day);

    // Update Current Weather
    document.getElementById('city-name').textContent = cityName;
    
    // Local Time
    const timeOptions = { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: data.timezone };
    document.getElementById('local-time').textContent = new Date().toLocaleTimeString([], timeOptions);

    document.getElementById('temperature').textContent = `${Math.round(current.temperature_2m)}°`;
    document.getElementById('description').textContent = weatherDetails.desc;
    document.getElementById('feels-like').textContent = `${Math.round(current.apparent_temperature)}°`;
    document.getElementById('humidity').textContent = `${current.relative_humidity_2m}%`;
    document.getElementById('wind-speed').textContent = `${current.wind_speed_10m} ${data.current_units.wind_speed_10m}`;
    document.getElementById('wind-dir').textContent = '↑';
    document.getElementById('wind-dir').style.transform = `rotate(${current.wind_direction_10m + 180}deg)`;
    document.getElementById('visibility').textContent = `${(current.visibility / 1000).toFixed(1)} km`;
    document.getElementById('pressure').textContent = `${current.pressure_msl} hPa`;
    document.getElementById('cloud-cover').textContent = `${current.cloud_cover}%`;
    
    const aqi = aqiData.current ? aqiData.current.us_aqi : null;
    const aqiEl = document.getElementById('aqi');
    aqiEl.textContent = aqi !== null ? aqi : 'N/A';
    if (aqi !== null) {
        aqiEl.style.color = getAqiColor(aqi);
        aqiEl.style.fontWeight = 'bold';
    } else {
        aqiEl.style.color = 'inherit';
        aqiEl.style.fontWeight = 'normal';
    }
    
    // UV Index (Extract from hourly data matching current time)
    const uvIndex = hourly.uv_index[hourly.time.indexOf(current.time)] ?? 0;
    document.getElementById('uv-index').textContent = uvIndex;
    
    // Sunrise/Sunset
    // Open-Meteo returns ISO strings for daily sunrise/sunset
    document.getElementById('sunrise').textContent = new Date(daily.sunrise[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById('sunset').textContent = new Date(daily.sunset[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Icon
    document.getElementById('weather-icon').src = `https://openweathermap.org/img/wn/${weatherDetails.icon}@4x.png`;

    // Background
    updateBackground(weatherDetails.bg);

    // Favorites Button State
    updateFavBtnState();

    // Process Forecast Data
    renderHourlyForecast(hourly, current.time); 
    renderDailyForecast(daily);
    checkWeatherAlerts(current, hourly);
    renderPrecipitationChart(daily);
    renderAqiChart(aqiData.hourly, current.time);
    renderSunChart(daily, current);
    renderMoonPhase(new Date(current.time));
}

function renderHourlyForecast(hourly, currentTimeIso) {
    const container = document.getElementById('hourly-forecast');
    container.innerHTML = '';

    // Find index of current time to start forecast from now
    // Match by "YYYY-MM-DDTHH" to handle minutes offset in current time
    const currentHourStr = currentTimeIso.substring(0, 13);
    let startIndex = hourly.time.findIndex(t => t.startsWith(currentHourStr));
    
    if (startIndex === -1) startIndex = 0;

    for (let i = startIndex; i < startIndex + 24; i++) {
        if (!hourly.time[i]) break;

        const date = new Date(hourly.time[i]);
        const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const code = hourly.weather_code[i];
        const temp = hourly.temperature_2m[i];
        const isDay = (date.getHours() > 6 && date.getHours() < 20) ? 1 : 0; // Approx day/night for icon
        const details = getWeatherDetails(code, isDay);
        
        const div = document.createElement('div');
        div.className = 'hourly-card';
        div.innerHTML = `
            <p>${time}</p>
            <img src="https://openweathermap.org/img/wn/${details.icon}.png" alt="icon">
            <p>${Math.round(temp)}°</p>
        `;
        container.appendChild(div);
    }
}

function renderDailyForecast(daily) {
    const container = document.getElementById('daily-forecast');
    container.innerHTML = '';

    // Open-Meteo daily is object of arrays
    for (let i = 0; i < daily.time.length; i++) {
        const date = new Date(daily.time[i]);
        const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
        const min = daily.temperature_2m_min[i];
        const max = daily.temperature_2m_max[i];
        const code = daily.weather_code[i];
        const details = getWeatherDetails(code, 1);

        const div = document.createElement('div');
        div.className = 'daily-row';
        div.innerHTML = `
            <span>${dayName}</span>
            <div style="display:flex; align-items:center;">
                <img src="https://openweathermap.org/img/wn/${details.icon}.png" alt="icon" style="width:30px">
                <span>${Math.round(max)}° / ${Math.round(min)}°</span>
            </div>
        `;
        container.appendChild(div);
    }
}

function renderPrecipitationChart(daily) {
    const canvas = document.getElementById('precip-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Ensure loader is hidden
    if (chartLoader) chartLoader.classList.add('hidden');

    if (typeof Chart === 'undefined') return;
    
    // Prepare data
    const labels = daily.time.map(t => new Date(t).toLocaleDateString('en-US', { weekday: 'short' }));
    const data = daily.precipitation_probability_max || [];

    if (precipChart) {
        precipChart.destroy();
    }

    precipChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Precipitation Probability (%)',
                data: data,
                backgroundColor: 'rgba(54, 162, 235, 0.6)',
                borderColor: 'rgba(54, 162, 235, 1)',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { 
                    beginAtZero: true, max: 100, 
                    title: { display: true, text: '%', color: '#fff' },
                    ticks: { color: '#fff' },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }
                },
                x: { 
                    grid: { display: false },
                    ticks: { color: '#fff' }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.parsed.y}%`
                    }
                }
            }
        }
    });
}

function renderAqiChart(hourly, currentTimeIso) {
    const canvas = document.getElementById('aqi-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (typeof Chart === 'undefined') return;

    // Find index of current time to start forecast from now
    const currentHourStr = currentTimeIso.substring(0, 13);
    let startIndex = hourly.time.findIndex(t => t.startsWith(currentHourStr));
    if (startIndex === -1) startIndex = 0;

    // Slice next 24 hours
    const labels = hourly.time.slice(startIndex, startIndex + 24).map(t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const data = hourly.us_aqi.slice(startIndex, startIndex + 24);

    if (aqiChart) {
        aqiChart.destroy();
    }

    aqiChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'US AQI',
                data: data,
                borderColor: '#00aaff',
                backgroundColor: 'rgba(0, 170, 255, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 4,
                pointBackgroundColor: data.map(val => getAqiColor(val))
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { 
                    beginAtZero: true, 
                    title: { display: true, text: 'AQI', color: '#fff' },
                    ticks: { color: '#fff' },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }
                },
                x: { 
                    grid: { display: false },
                    ticks: { color: '#fff', maxTicksLimit: 8 }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => `AQI: ${context.parsed.y}`
                    }
                }
            }
        }
    });
}

function renderSunChart(daily, current) {
    const canvas = document.getElementById('sun-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const labelsContainer = document.getElementById('sun-labels');

    // Set canvas dimensions
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = 130; // Fixed height for the arc

    const sunriseStr = daily.sunrise[0];
    const sunsetStr = daily.sunset[0];
    const currentStr = current.time;

    // Convert to timestamps for comparison
    const sunriseTime = new Date(sunriseStr).getTime();
    const sunsetTime = new Date(sunsetStr).getTime();
    const currentTime = new Date(currentStr).getTime();

    // Calculate progress (0 to 1)
    let progress = 0;
    if (currentTime > sunriseTime && currentTime < sunsetTime) {
        progress = (currentTime - sunriseTime) / (sunsetTime - sunriseTime);
    } else if (currentTime >= sunsetTime) {
        progress = 1;
    }

    // Draw
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const centerX = canvas.width / 2;
    const centerY = canvas.height - 20; // Bottom padding
    const radius = Math.min(centerX, canvas.height) - 30;

    // Draw Arc (Background)
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, Math.PI, 0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Sun
    const angle = Math.PI + (progress * Math.PI);
    const sunX = centerX + radius * Math.cos(angle);
    const sunY = centerY + radius * Math.sin(angle);

    // Sun Glow
    const gradient = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, 20);
    gradient.addColorStop(0, 'rgba(255, 223, 0, 1)');
    gradient.addColorStop(1, 'rgba(255, 223, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
    ctx.fill();

    // Sun Core
    ctx.fillStyle = '#FFD700';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 8, 0, Math.PI * 2);
    ctx.fill();

    // Update Labels
    const sunriseLabel = new Date(sunriseStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const sunsetLabel = new Date(sunsetStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Calculate daylight duration
    const diffMs = sunsetTime - sunriseTime;
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    labelsContainer.innerHTML = `<span>🌅 ${sunriseLabel}</span><span>☀️ ${hours}h ${minutes}m</span><span>🌇 ${sunsetLabel}</span>`;
}

function renderMoonPhase(date) {
    const canvas = document.getElementById('moon-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const nameEl = document.getElementById('moon-phase-name');
    const illumEl = document.getElementById('moon-illumination');

    // Calculate Phase (Synodic Month approx 29.53 days)
    const synodic = 29.53058867;
    const baseDate = new Date('2000-01-06T18:14:00Z'); // Known New Moon
    const diff = date.getTime() - baseDate.getTime();
    const days = diff / 86400000;
    let phase = (days % synodic) / synodic;
    if (phase < 0) phase += 1;

    // Determine Name
    let phaseName = '';
    if (phase < 0.03 || phase > 0.97) phaseName = 'New Moon';
    else if (phase < 0.22) phaseName = 'Waxing Crescent';
    else if (phase < 0.28) phaseName = 'First Quarter';
    else if (phase < 0.47) phaseName = 'Waxing Gibbous';
    else if (phase < 0.53) phaseName = 'Full Moon';
    else if (phase < 0.72) phaseName = 'Waning Gibbous';
    else if (phase < 0.78) phaseName = 'Last Quarter';
    else phaseName = 'Waning Crescent';

    nameEl.textContent = phaseName;
    illumEl.textContent = `${Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100)}% Illumination`;

    // Draw Moon
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const r = 25;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background (Dark side)
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#2c3e50'; // Dark blue-grey
    ctx.fill();

    // Lit side logic
    ctx.fillStyle = '#f1c40f'; // Moon yellow
    
    ctx.beginPath();
    if (phase <= 0.5) ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2); // Waxing: Right side lit
    else ctx.arc(cx, cy, r, Math.PI / 2, -Math.PI / 2); // Waning: Left side lit
    ctx.fill();

    // Ellipse for the terminator
    const xRadius = r * Math.cos(phase * 2 * Math.PI);
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.abs(xRadius), r, 0, 0, Math.PI * 2);
    
    // Determine fill for ellipse
    if (phase <= 0.5) {
        if (phase < 0.25) ctx.fillStyle = '#2c3e50'; // Dark
        else ctx.fillStyle = '#f1c40f'; // Lit
    } else {
        if (phase < 0.75) ctx.fillStyle = '#f1c40f'; // Lit
        else ctx.fillStyle = '#2c3e50'; // Dark
    }
    ctx.fill();
}

function checkWeatherAlerts(current, hourly) {
    const alertBox = document.getElementById('weather-alert');
    alertBox.className = 'weather-alert hidden'; // Reset
    let alertMsg = '';
    let alertIcon = '';
    let isSevere = false;

    // 1. Thunderstorm Check (Current)
    if ([95, 96, 99].includes(current.weather_code)) {
        alertMsg = 'Thunderstorm warning currently in effect';
        alertIcon = IMG_THUNDER;
        isSevere = true;
    }
    // 2. Snow Check (Current)
    else if ([71, 73, 75, 85, 86].includes(current.weather_code)) {
        alertMsg = 'Snowfall warning currently in effect';
        alertIcon = IMG_SNOW;
    }
    // 3. High Wind Check
    else {
        const windThreshold = currentUnit === 'metric' ? 20 : 45; // 20m/s or 45mph
        if (current.wind_speed_10m > windThreshold) {
            alertMsg = `High wind warning (${current.wind_speed_10m} ${currentUnit === 'metric' ? 'm/s' : 'mph'})`;
            // No specific icon for wind, using text only or generic
        }
    }

    // 4. Rain Check (Forecast) - Only if no other alert
    if (!alertMsg) {
        // Find index of current hour
        const currentHourStr = current.time.substring(0, 13);
        const currentIndex = hourly.time.findIndex(t => t.startsWith(currentHourStr));
    
        if (currentIndex !== -1) {
            let maxRain = 0;
            // Check next 2 slots
            for (let i = currentIndex; i <= currentIndex + 1; i++) {
                if (i >= hourly.time.length) break;
                const rainAmount = (hourly.rain[i] || 0) + (hourly.showers[i] || 0);
                if (rainAmount > 0.1) maxRain = Math.max(maxRain, rainAmount);
            }
            if (maxRain > 0) {
                alertMsg = `Rain expected in the next hour (~${maxRain}mm)`;
                alertIcon = IMG_RAIN;
            }
        }
    }

    if (alertMsg) {
        alertBox.innerHTML = `${alertIcon ? `<img src="${alertIcon}" alt="Alert" style="width:24px;height:24px;">` : ''} ${alertMsg}`;
        alertBox.classList.remove('hidden');
        if (isSevere) alertBox.classList.add('severe');

        // Send Push Notification if severe and permission granted
        if (isSevere && Notification.permission === 'granted' && alertMsg !== lastAlertMsg) {
            new Notification('Severe Weather Alert', {
                body: alertMsg,
                icon: alertIcon || IMG_THUNDER
            });
            lastAlertMsg = alertMsg;
        }
    } else {
        alertBox.classList.add('hidden');
        lastAlertMsg = '';
    }
}

function updateBackground(bgClass) {
    document.body.className = ''; // Reset
    if (document.body.classList.contains('dark-mode')) document.body.classList.add('dark-mode'); // Keep dark mode
    document.body.classList.add(bgClass);
}

// --- Map Functions ---

function initMap() {
    if (map) {
        map.invalidateSize();
        return;
    }

    const lat = currentLat || 51.505; // Default to London if no location
    const lon = currentLon || -0.09;
    const zoom = currentLat ? 13 : 2; // Zoom out if default

    map = L.map('map-view').setView([lat, lon], zoom);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    if (currentLat && currentLon) {
        marker = L.marker([lat, lon]).addTo(map);
    }

    map.on('click', (e) => {
        fetchWeatherByCoords(e.latlng.lat, e.latlng.lng);
    });
}

function updateMap(lat, lon) {
    if (!map) return;

    if (marker) {
        marker.setLatLng([lat, lon]);
    } else {
        marker = L.marker([lat, lon]).addTo(map);
    }
    map.setView([lat, lon], 13);
}

// --- Helper Functions ---

function showLoading(isLoading) {
    const loader = document.getElementById('loading');
    if (isLoading) {
        loader.classList.remove('hidden');
    } else {
        loader.classList.add('hidden');
    }
}

function showError(message) {
    const errorDiv = document.getElementById('error-message');
    errorDiv.textContent = message;
    errorDiv.classList.remove('hidden');
    showLoading(false);
}

function saveLastData(data, city) {
    localStorage.setItem('lastCity', city);
    localStorage.setItem('lastWeather', JSON.stringify({ data, city, timestamp: Date.now() }));
}

// --- WMO Code Mapping ---
function getWeatherDetails(code, isDay) {
    const suffix = isDay ? 'd' : 'n';
    // Mapping WMO codes to OpenWeatherMap icons and our CSS backgrounds
    const codes = {
        0: { desc: 'Clear sky', icon: `01${suffix}`, bg: isDay ? 'bg-clear' : 'bg-night' },
        1: { desc: 'Mainly clear', icon: `02${suffix}`, bg: 'bg-clouds' },
        2: { desc: 'Partly cloudy', icon: `03${suffix}`, bg: 'bg-clouds' },
        3: { desc: 'Overcast', icon: `04${suffix}`, bg: 'bg-clouds' },
        45: { desc: 'Fog', icon: `50${suffix}`, bg: 'bg-clouds' },
        48: { desc: 'Depositing rime fog', icon: `50${suffix}`, bg: 'bg-clouds' },
        51: { desc: 'Light drizzle', icon: `09${suffix}`, bg: 'bg-rain' },
        53: { desc: 'Moderate drizzle', icon: `09${suffix}`, bg: 'bg-rain' },
        55: { desc: 'Dense drizzle', icon: `09${suffix}`, bg: 'bg-rain' },
        61: { desc: 'Slight rain', icon: `10${suffix}`, bg: 'bg-rain' },
        63: { desc: 'Moderate rain', icon: `10${suffix}`, bg: 'bg-rain' },
        65: { desc: 'Heavy rain', icon: `10${suffix}`, bg: 'bg-rain' },
        71: { desc: 'Slight snow', icon: `13${suffix}`, bg: 'bg-snow' },
        73: { desc: 'Moderate snow', icon: `13${suffix}`, bg: 'bg-snow' },
        75: { desc: 'Heavy snow', icon: `13${suffix}`, bg: 'bg-snow' },
        95: { desc: 'Thunderstorm', icon: `11${suffix}`, bg: 'bg-rain' },
        96: { desc: 'Thunderstorm with hail', icon: `11${suffix}`, bg: 'bg-rain' },
        99: { desc: 'Thunderstorm with heavy hail', icon: `11${suffix}`, bg: 'bg-rain' }
    };
    return codes[code] || { desc: 'Unknown', icon: `01${suffix}`, bg: 'bg-clear' };
}

function getAqiColor(aqi) {
    if (aqi <= 50) return '#00e400'; // Good (Green)
    if (aqi <= 100) return '#ffff00'; // Moderate (Yellow)
    if (aqi <= 150) return '#ff7e00'; // Unhealthy for Sensitive Groups (Orange)
    if (aqi <= 200) return '#ff0000'; // Unhealthy (Red)
    if (aqi <= 300) return '#8f3f97'; // Very Unhealthy (Purple)
    return '#7e0023'; // Hazardous (Maroon)
}

// --- Favorites Logic ---

function toggleFavorite() {
    if (!currentCity) return;
    
    const index = favorites.indexOf(currentCity);
    if (index === -1) {
        favorites.push(currentCity);
    } else {
        favorites.splice(index, 1);
    }
    
    localStorage.setItem('weatherFavorites', JSON.stringify(favorites));
    updateFavBtnState();
    renderFavorites();
}

function updateFavBtnState() {
    if (favorites.includes(currentCity)) {
        favBtn.innerHTML = ICON_STAR_FILLED;
        favBtn.classList.add('active');
    } else {
        favBtn.innerHTML = ICON_STAR_OUTLINE;
        favBtn.classList.remove('active');
    }
}

function renderFavorites() {
    favoritesBar.innerHTML = '';
    if (favorites.length > 0) favoritesBar.classList.remove('hidden');
    else favoritesBar.classList.add('hidden');

    favorites.forEach(city => {
        const chip = document.createElement('div');
        chip.className = 'fav-chip';
        chip.textContent = city;
        chip.addEventListener('click', () => fetchWeatherByCity(city));
        favoritesBar.appendChild(chip);
    });
}

init();