/**
 * Date Picker Component
 * 
 * A compact calendar dropdown that shows available dates with detection data,
 * allowing users to view historical detections.
 */

import { useState, useEffect, useRef } from 'react';
import { localDate } from '../utils/localDate';

function DatePicker({ onDateSelect, selectedDate, onResetToday }) {
  // State for dropdown visibility
  const [isOpen, setIsOpen] = useState(false);
  
  // State for current month being viewed
  const [viewDate, setViewDate] = useState(new Date());
  
  // State for dates with detection data
  const [datesWithData, setDatesWithData] = useState(new Set());
  const [loading, setLoading] = useState(false);
  
  // Ref for click-outside detection
  const dropdownRef = useRef(null);

  // Fetch available dates when dropdown opens
  useEffect(() => {
    if (isOpen && datesWithData.size === 0) {
      fetchDates();
    }
  }, [isOpen]);

  // Close dropdown when clicking/tapping outside
  useEffect(() => {
    if (!isOpen) return;
    
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    
    const timeoutId = setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
      document.addEventListener('touchend', handleClickOutside);
    }, 100);
    
    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('touchend', handleClickOutside);
    };
  }, [isOpen]);

  async function fetchDates() {
    setLoading(true);
    try {
      const response = await fetch('/api/detections/dates');
      if (response.ok) {
        const data = await response.json();
        setDatesWithData(new Set(data.map(d => d.date)));
      }
    } catch (error) {
      console.error('Error fetching dates:', error);
    } finally {
      setLoading(false);
    }
  }

  function handleDateClick(date) {
    // If selecting today, return to live/auto-updating mode
    if (date === today && onResetToday) {
      onResetToday();
    } else {
      onDateSelect(date);
    }
    setIsOpen(false);
  }

  // Get today's date string
  const today = localDate();

  // Navigate months
  function prevMonth() {
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1));
  }

  function nextMonth() {
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1));
  }

  // Generate calendar days for current month view
  function getCalendarDays() {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    
    // First day of the month
    const firstDay = new Date(year, month, 1);
    // Last day of the month
    const lastDay = new Date(year, month + 1, 0);
    
    // Day of week the month starts on (0 = Sunday, 1 = Monday, etc.)
    // Adjust to start week on Monday
    let startDayOfWeek = firstDay.getDay() - 1;
    if (startDayOfWeek < 0) startDayOfWeek = 6;
    
    const days = [];
    
    // Add empty cells for days before the first of the month
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push(null);
    }
    
    // Add all days of the month
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      days.push({
        day,
        dateStr,
        hasData: datesWithData.has(dateStr),
        isToday: dateStr === today,
        isSelected: dateStr === selectedDate,
        isFuture: dateStr > today
      });
    }
    
    return days;
  }

  const calendarDays = getCalendarDays();
  const monthYear = viewDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center sm:justify-start gap-2 bg-surface border border-line rounded-lg p-2 sm:px-3 sm:py-2.5 text-sm text-ink-2 hover:border-accent hover:bg-sunken transition-colors"
        title="Browse Dates"
      >
        {/* Icon - always visible */}
        <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        {/* Text - hidden on mobile */}
        <span className="font-medium whitespace-nowrap hidden xl:inline">Browse Dates</span>
        <svg 
          className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} 
          fill="none" 
          stroke="currentColor" 
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Calendar dropdown */}
      {isOpen && (
        <>
          {/* Mobile backdrop */}
          <div className="fixed inset-0 z-40 sm:hidden bg-black/20" onClick={() => setIsOpen(false)} />
          
          {/* Calendar */}
          <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-16 sm:top-auto mt-0 sm:mt-2 bg-surface rounded-xl shadow-lg border border-line z-50 overflow-hidden w-auto sm:w-[340px]">
          {/* Month navigation */}
          <div className="flex items-center justify-between p-3 border-b border-line bg-sunken">
            <button
              onClick={prevMonth}
              className="p-1 hover:bg-accent-soft rounded transition-colors"
            >
              <svg className="w-5 h-5 text-ink-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <span className="font-medium text-ink">{monthYear}</span>
            <button
              onClick={nextMonth}
              className="p-1 hover:bg-accent-soft rounded transition-colors"
            >
              <svg className="w-5 h-5 text-ink-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
          
          {loading ? (
            <div className="p-8 text-center text-ink-2">
              Loading...
            </div>
          ) : (
            <div className="p-3">
              {/* Day headers */}
              <div className="grid grid-cols-7 gap-1 mb-2">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
                  <div key={i} className="h-6 flex items-center justify-center text-xs font-medium text-ink-3">
                    {day}
                  </div>
                ))}
              </div>
              
              {/* Calendar grid */}
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((dayInfo, i) => (
                  <div key={i} className="aspect-square">
                    {dayInfo ? (
                      <button
                        onClick={() => !dayInfo.isFuture && dayInfo.hasData && handleDateClick(dayInfo.dateStr)}
                        disabled={dayInfo.isFuture || !dayInfo.hasData}
                        className={`w-full h-full rounded-lg text-sm relative flex items-center justify-center transition-colors
                          ${dayInfo.isSelected 
                            ? 'bg-accent text-on-accent font-medium' 
                            : dayInfo.isToday
                            ? 'bg-sunken text-ink font-medium'
                            : dayInfo.hasData && !dayInfo.isFuture
                            ? 'hover:bg-sunken text-ink cursor-pointer'
                            : 'text-accent cursor-default'
                          }
                        `}
                      >
                        {dayInfo.day}
                        {/* Dot indicator for days with data */}
                        {dayInfo.hasData && !dayInfo.isSelected && (
                          <span className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${dayInfo.isToday ? 'bg-accent' : 'bg-accent'}`} />
                        )}
                      </button>
                    ) : (
                      <div className="w-full h-full" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          </div>
        </>
      )}
    </div>
  );
}

export default DatePicker;

