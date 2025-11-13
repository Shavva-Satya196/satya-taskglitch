import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DerivedTask, Metrics, Task } from '@/types';
import {
  computeAverageROI,
  computePerformanceGrade,
  computeRevenuePerHour,
  computeTimeEfficiency,
  computeTotalRevenue,
  withDerived,
  sortTasks as sortDerived,
} from '@/utils/logic';
// Local storage removed per request; keep everything in memory
import { generateSalesTasks } from '@/utils/seed';

interface UseTasksState {
  tasks: Task[];
  loading: boolean;
  error: string | null;
  derivedSorted: DerivedTask[];
  metrics: Metrics;
  lastDeleted: Task | null;
  addTask: (task: Omit<Task, 'id'> & { id?: string }) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  undoDelete: () => void;
  clearLastDeleted: () => void;
}

const INITIAL_METRICS: Metrics = {
  totalRevenue: 0,
  totalTimeTaken: 0,
  timeEfficiencyPct: 0,
  revenuePerHour: 0,
  averageROI: 0,
  performanceGrade: 'Needs Improvement',
};

export function useTasks(): UseTasksState {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastDeleted, setLastDeleted] = useState<Task | null>(null);
  const fetchedRef = useRef(false);

  function normalizeTasks(input: unknown[]): Task[] {
    if (!Array.isArray(input)) return [];
    
    const now = Date.now();
    return input.map((item: unknown, idx: number) => {
      // Type guard to ensure we have an object
      if (typeof item !== 'object' || item === null) {
        // Return a default task if the item is not an object
        return {
          id: `generated-${Date.now()}-${idx}`,
          title: 'Untitled Task',
          revenue: 0,
          timeTaken: 1,
          priority: 'Medium',
          status: 'Todo',
          notes: '',
          createdAt: new Date(now - (idx + 1) * 24 * 3600 * 1000).toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      
      const task = item as Partial<Task>;
      const created = task.createdAt ? new Date(task.createdAt) : new Date(now - (idx + 1) * 24 * 3600 * 1000);
      const completed = task.completedAt || (task.status === 'Done' ? new Date(created.getTime() + 24 * 3600 * 1000).toISOString() : undefined);
      
      return {
        id: task.id || `generated-${Date.now()}-${idx}`,
        title: task.title || 'Untitled Task',
        revenue: typeof task.revenue === 'number' ? task.revenue : 0,
        timeTaken: typeof task.timeTaken === 'number' && task.timeTaken > 0 ? task.timeTaken : 1,
        priority: task.priority || 'Medium',
        status: task.status || 'Todo',
        notes: task.notes || '',
        createdAt: created.toISOString(),
        updatedAt: new Date().toISOString(),
        completedAt: completed
      };
    });
  }

  // Initial load: public JSON -> fallback generated dummy
  useEffect(() => {
    let isMounted = true;
    
    async function load() {
      try {
        const res = await fetch('/tasks.json');
        if (!res.ok) throw new Error(`Failed to load tasks.json (${res.status})`);
        const data = await res.json();
        if (isMounted) {
          setTasks(normalizeTasks(Array.isArray(data) ? data : []));
        }
      } catch (err) {
        console.warn('Using generated tasks (no tasks.json):', err);
        if (isMounted) {
          const generatedTasks = generateSalesTasks(10);
          setTasks(normalizeTasks(Array.isArray(generatedTasks) ? generatedTasks : []));
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          fetchedRef.current = true;
        }
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, []);

  // Removed the second useEffect that was causing duplicate fetches

  const derivedSorted = useMemo<DerivedTask[]>(() => {
    const withRoi = tasks.map(withDerived);
    return sortDerived(withRoi);
  }, [tasks]);

  const metrics = useMemo<Metrics>(() => {
    if (tasks.length === 0) return INITIAL_METRICS;
    const totalRevenue = computeTotalRevenue(tasks);
    const totalTimeTaken = tasks.reduce((sum: number, task: Task) => sum + task.timeTaken, 0);
    const timeEfficiencyPct = computeTimeEfficiency(tasks);
    const revenuePerHour = computeRevenuePerHour(tasks);
    const averageROI = computeAverageROI(tasks);
    const performanceGrade = computePerformanceGrade(averageROI);
    return { 
      totalRevenue, 
      totalTimeTaken, 
      timeEfficiencyPct, 
      revenuePerHour, 
      averageROI, 
      performanceGrade 
    };
  }, [tasks]);

  const addTask = useCallback((task: Omit<Task, 'id'> & { id?: string }) => {
    const newTask = {
      ...task,
      id: task.id || String(Date.now()),
      createdAt: task.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setTasks((prevTasks: Task[]) => [...prevTasks, newTask]);
  }, []);

  const updateTask = useCallback((id: string, patch: Partial<Task>) => {
    setTasks((prevTasks: Task[]) => {
      return prevTasks.map((task: Task) => {
        if (task.id !== id) return task;
        
        const merged = { 
          ...task, 
          ...patch,
          updatedAt: new Date().toISOString()
        } as Task;
        
        // Set completedAt if task is being marked as done
        if (task.status !== 'Done' && merged.status === 'Done' && !merged.completedAt) {
          merged.completedAt = new Date().toISOString();
        }
        
        // Ensure timeTaken remains > 0
        if (merged.timeTaken <= 0) {
          merged.timeTaken = 1;
        }
        
        return merged;
      });
    });
  }, []);

  const deleteTask = useCallback((id: string) => {
    setTasks((prev: Task[]) => {
      const target = prev.find((t: Task) => t.id === id) || null;
      setLastDeleted(target);
      return prev.filter((t: Task) => t.id !== id);
    });
  }, []);

  const undoDelete = useCallback(() => {
    if (!lastDeleted) return;
    setTasks((prev: Task[]) => [...prev, lastDeleted]);
    setLastDeleted(null);
  }, [lastDeleted]);

  const clearLastDeleted = useCallback(() => {
    setLastDeleted(null);
  }, []);

  return { 
    tasks, 
    loading, 
    error, 
    derivedSorted, 
    metrics, 
    lastDeleted, 
    addTask, 
    updateTask, 
    deleteTask, 
    undoDelete,
    clearLastDeleted
  };
}


